import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, test } from "node:test";

// The versioned API against the real database; only Portal's introspection is stubbed.
// Fixture rows use a test-only issuer and generated IDs, and are removed after the run.
const key = Symbol.for("api-v1-integration");
const issuer = "https://api-v1-test.invalid";
const resource = "https://api-v1-test.invalid/api";
const state = { tokens: new Map() };
globalThis[key] = state;
Object.assign(process.env, {
  WEBSITE_OIDC_ISSUER: issuer,
  WEBSITE_PUBLIC_ORIGIN: "https://site.api-v1-test.invalid",
  WEBSITE_OIDC_CLIENT_ID: "website",
  WEBSITE_OIDC_CLIENT_SECRET: "a".repeat(32),
  WEBSITE_SESSION_SECRET: "b".repeat(32),
  WEBSITE_API_RESOURCE: resource,
});
const openidStub = `const state = globalThis[Symbol.for("api-v1-integration")];
  export class WWWAuthenticateChallengeError extends Error { status = 401; }
  export class ResponseBodyError extends Error {}
  export const ClientSecretBasic = () => ({}); export const allowInsecureRequests = () => {};
  export async function discovery() { return {}; }
  export async function tokenIntrospection(config, token) { return state.tokens.get(token) ?? { active: false }; }`;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.endsWith("/auth/server/identity.server.ts") &&
      specifier === "openid-client"
    )
      return { url: "api-v1-integration:openid-client", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "api-v1-integration:openid-client")
      return { format: "module", source: openidStub, shortCircuit: true };
    return next(url, context);
  },
});
const { apiV1Response } = await import("../src/features/api/server/dispatch.server.ts");
const { apiQuotas } = await import("../src/features/api/server/quota.server.ts");
const { applyContentChange, ContentError, readAdminContent } =
  await import("../src/features/content/server/content-admin.functions.ts");
const { applyPublicationChange, PublicationError } =
  await import("../src/features/publications/server/publication-admin.functions.ts");
const { websiteDb } = await import("../src/server/db.server.ts");

const db = websiteDb();
const run = randomUUID().slice(0, 8);
const people = {
  editor: { id: randomUUID(), subject: randomUUID(), roles: ["website:editor"] },
  member: { id: randomUUID(), subject: randomUUID(), roles: ["website:member"] },
  other: { id: randomUUID(), subject: randomUUID(), roles: ["website:member"] },
};
const created = { posts: [], publications: [], categories: [] };

function tokenFor(person) {
  const value = `api-v1-${person.subject}`;
  state.tokens.set(value, {
    active: true,
    sub: person.subject,
    client_id: "hsulab-cli",
    aud: resource,
    iss: issuer,
    exp: Math.floor(Date.now() / 1000) + 300,
    email: `${person.subject}@hsulab.test`,
    email_verified: true,
    name: `API ${person.subject.slice(0, 6)}`,
    hsulab_roles: person.roles,
  });
  return value;
}
/** The identity the cookie path would build for the same account. */
const identityOf = (person) => ({
  state: "authenticated",
  issuer,
  subject: person.subject,
  roles: person.roles.map((role) => role.slice(8)),
  member: { id: person.id, displayName: "x", title: null },
});

async function call(person, method, path, body) {
  apiQuotas.write.reset();
  const response = await apiV1Response(
    new Request(`https://site.api-v1-test.invalid/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${tokenFor(person)}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    "203.0.113.30",
  );
  return { status: response.status, body: await response.json() };
}

after(async () => {
  try {
    const ids = [...created.posts, ...created.publications, ...created.categories];
    await db.contentAudit.deleteMany({ where: { contentId: { in: ids } } });
    await db.post.deleteMany({ where: { id: { in: created.posts } } });
    await db.publication.deleteMany({ where: { id: { in: created.publications } } });
    await db.postCategory.deleteMany({ where: { id: { in: created.categories } } });
    await db.member.deleteMany({ where: { id: { in: Object.values(people).map((p) => p.id) } } });
  } finally {
    hooks.deregister();
    await db.$disconnect();
  }
});

test("API content writes follow the workspace's permissions, versions and audit", async () => {
  await db.member.createMany({
    data: Object.entries(people).map(([name, person]) => ({
      id: person.id,
      displayName: `API test ${name}`,
      centralIssuer: issuer,
      centralSubject: person.subject,
    })),
  });
  const news = { kind: "news", slug: `api-news-${run}`, title: "API news", body: "Plain body" };

  // Members cannot write news, through the API or the server-only function alike.
  const refused = await call(people.member, "POST", "/content", news);
  assert.deepEqual(refused, { status: 403, body: { error: "forbidden" } });
  await assert.rejects(
    applyContentChange(identityOf(people.member), { action: "create", ...news }),
    (error) => error instanceof ContentError && error.code === "FORBIDDEN",
  );
  assert.equal((await call(people.member, "GET", "/content?kind=news")).status, 403);

  const createdNews = await call(people.editor, "POST", "/content", news);
  assert.equal(createdNews.status, 201);
  assert.equal(createdNews.body.version, 1);
  created.posts.push(createdNews.body.id);
  const audit = await db.contentAudit.findFirst({ where: { contentId: createdNews.body.id } });
  assert.equal(audit.actorSubject, people.editor.subject, "the token's account is the actor");
  assert.equal(audit.actorMemberId, people.editor.id);

  // A member's own blog post.
  const blog = await call(people.member, "POST", "/content", {
    kind: "blog",
    slug: `api-blog-${run}`,
    title: "API blog",
    body: "<p>First</p>",
    bodyFormat: "RICH_HTML",
  });
  assert.equal(blog.status, 201);
  created.posts.push(blog.body.id);
  const path = `/content/blog/${blog.body.id}`;
  const read = await call(people.member, "GET", path);
  assert.equal(read.status, 200);
  assert.equal(read.body.body, "<p>First</p>");
  assert.deepEqual(
    read.body.authors.map((author) => author.memberId),
    [people.member.id],
  );

  // Someone else's post reads as missing and cannot be changed.
  assert.deepEqual(await call(people.other, "GET", path), {
    status: 404,
    body: { error: "not_found" },
  });
  assert.equal(
    await readAdminContent(identityOf(people.other), { kind: "blog", id: blog.body.id }),
    null,
  );
  const update = {
    version: 1,
    slug: `api-blog-${run}`,
    title: "API blog, edited",
    body: "<p>Second</p>",
    bodyFormat: "RICH_HTML",
  };
  assert.equal((await call(people.other, "PATCH", path, update)).status, 403);
  assert.equal((await call(people.other, "GET", `${path}/deletion`)).status, 403);

  // Stripped markup is refused and nothing changes.
  const dirty = await call(people.member, "PATCH", path, {
    ...update,
    body: '<p style="position: absolute">Second</p>',
  });
  assert.equal(dirty.status, 422);
  assert.equal(dirty.body.error, "content_rejected");
  assert.deepEqual(dirty.body.details.removed, [{ kind: "style", name: "position", path: "p[1]" }]);
  assert.equal((await db.post.findUnique({ where: { id: blog.body.id } })).version, 1);

  // A member must stay an author.
  const leaving = await call(people.member, "PATCH", path, {
    ...update,
    authors: [{ memberId: null, externalName: "Someone else" }],
  });
  assert.deepEqual(leaving, { status: 422, body: { error: "author_required" } });

  const saved = await call(people.member, "PATCH", path, update);
  assert.deepEqual(saved, { status: 200, body: { kind: "blog", id: blog.body.id, version: 2 } });
  const stale = await call(people.member, "PATCH", path, update);
  assert.deepEqual(stale, { status: 409, body: { error: "conflict" } });

  const published = await call(people.member, "POST", `${path}/publish`, { version: 2 });
  assert.equal(published.body.version, 3);
  assert.equal((await call(people.member, "POST", `${path}/publish`, { version: 3 })).status, 409);
  const translated = await call(people.member, "POST", `${path}/translate`, { version: 3 });
  assert.equal(translated.status, 201);
  created.posts.push(translated.body.id);
  assert.equal(
    (await call(people.member, "POST", `${path}/translate`, { version: 3 })).body.error,
    "translation_exists",
  );
  assert.equal(
    (await call(people.member, "POST", `${path}/unpublish`, { version: 3 })).status,
    200,
  );

  // Deleting needs the reviewed impact.
  const impact = await call(people.member, "GET", `${path}/deletion`);
  assert.equal(impact.status, 200);
  assert.match(impact.body.impactKey, /^[a-f0-9]{64}$/);
  const wrongKey = await call(people.member, "POST", `${path}/delete`, {
    version: impact.body.version,
    impactKey: "0".repeat(64),
  });
  assert.equal(wrongKey.status, 409);
  const deleted = await call(people.member, "POST", `${path}/delete`, {
    version: impact.body.version,
    impactKey: impact.body.impactKey,
  });
  assert.equal(deleted.status, 200);

  // The member's list is their own blog posts only, paged with an opaque cursor.
  const list = await call(people.member, "GET", "/content?mine=true");
  assert.equal(list.status, 200);
  assert.equal(list.body.viewer.level, "member");
  assert.ok(list.body.items.every((item) => item.kind === "blog"));
  assert.ok(list.body.nextCursor === null || typeof list.body.nextCursor === "string");
});

test("taxonomy and options keep their editor/member split", async () => {
  const options = await call(people.member, "GET", "/post-options");
  assert.equal(options.status, 200);
  assert.ok(Array.isArray(options.body.categories));
  const category = {
    action: "create-category",
    slug: `api-category-${run}`,
    nameZh: "API 分類",
    nameEn: null,
  };
  assert.equal((await call(people.member, "POST", "/taxonomy", category)).status, 403);
  const made = await call(people.editor, "POST", "/taxonomy", category);
  assert.equal(made.status, 200);
  created.categories.push(made.body.id);
  assert.equal(
    (await call(people.editor, "POST", "/taxonomy", category)).body.error,
    "duplicate_slug",
  );
});

test("API publication writes follow the workspace's rules", async () => {
  const output = {
    title: `API output ${run}`,
    venue: "",
    year: 2026,
    type: "RESEARCH",
    doi: null,
    authors: [],
    body: "<p>Summary of the work.</p>",
  };
  const rejected = await call(people.member, "POST", "/publications", {
    ...output,
    bodyEn: '<p>English<iframe src="https://example.org"></iframe></p>',
  });
  assert.equal(rejected.status, 422);
  assert.equal(rejected.body.details.field, "bodyEn");
  assert.deepEqual(rejected.body.details.removed, [{ kind: "element", name: "iframe" }]);

  const made = await call(people.member, "POST", "/publications", output);
  assert.equal(made.status, 201);
  created.publications.push(made.body.id);
  const path = `/publications/${made.body.id}`;
  const read = await call(people.member, "GET", path);
  assert.equal(read.body.body, "<p>Summary of the work.</p>");
  assert.deepEqual(
    read.body.authors.map((author) => author.memberId),
    [people.member.id],
    "a member's new output names them",
  );
  assert.equal((await call(people.other, "GET", path)).status, 404);

  // Choosing the lab's selection is an editor's decision, here and in the workspace.
  const showcase = { version: 1, showcased: true };
  assert.equal((await call(people.member, "POST", `${path}/showcase`, showcase)).status, 403);
  await assert.rejects(
    applyPublicationChange(identityOf(people.member), {
      action: "showcase",
      id: made.body.id,
      ...showcase,
    }),
    (error) => error instanceof PublicationError && error.code === "FORBIDDEN",
  );
  const shown = await call(people.editor, "POST", `${path}/showcase`, showcase);
  assert.deepEqual(shown.body, { id: made.body.id, version: 2 });

  const published = await call(people.member, "POST", `${path}/publish`, { version: 2 });
  assert.equal(published.body.version, 3);
  const self = [{ memberId: people.member.id, externalName: null }];
  assert.deepEqual(await call(people.member, "PATCH", path, { ...output, version: 3 }), {
    status: 422,
    body: { error: "author_required" },
  });
  assert.equal(
    (await call(people.member, "PATCH", path, { ...output, authors: self, version: 3 })).status,
    409,
    "a published output is not edited in place",
  );
  const unlinked = await call(people.editor, "POST", `${path}/author-links`, {
    action: "unlink",
    version: 3,
    position: 1,
  });
  assert.deepEqual(unlinked.body, { id: made.body.id, version: 4 });
  const relinked = await call(people.member, "POST", `${path}/author-links`, {
    action: "link",
    version: 4,
    position: 1,
    memberId: people.member.id,
  });
  assert.equal(relinked.status, 200);
  const members = await call(people.member, "GET", "/publications/members");
  assert.ok(members.body.members.some((entry) => entry.id === people.member.id));
  const impact = await call(people.member, "GET", `${path}/deletion`);
  const deleted = await call(people.member, "POST", `${path}/delete`, {
    version: impact.body.version,
    impactKey: impact.body.impactKey,
  });
  assert.equal(deleted.status, 200);
});
