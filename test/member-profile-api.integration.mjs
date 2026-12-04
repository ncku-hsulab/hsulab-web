import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, test } from "node:test";

// `/api/v1/profile` against the real database and object storage; only Portal's token
// introspection is stubbed. Fixture rows use a test-only issuer and are removed afterwards.
const key = Symbol.for("profile-api-integration");
const issuer = "https://profile-api-test.invalid";
const resource = "https://profile-api-test.invalid/api";
const origin = "https://site.profile-api-test.invalid";
const state = { tokens: new Map() };
globalThis[key] = state;
Object.assign(process.env, {
  WEBSITE_OIDC_ISSUER: issuer,
  WEBSITE_PUBLIC_ORIGIN: origin,
  WEBSITE_OIDC_CLIENT_ID: "website",
  WEBSITE_OIDC_CLIENT_SECRET: "a".repeat(32),
  WEBSITE_SESSION_SECRET: "b".repeat(32),
  WEBSITE_API_RESOURCE: resource,
});
const openidStub = `const state = globalThis[Symbol.for("profile-api-integration")];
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
      return { url: "profile-api-integration:openid-client", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "profile-api-integration:openid-client")
      return { format: "module", source: openidStub, shortCircuit: true };
    return next(url, context);
  },
});
const { apiV1Response } = await import("../src/features/api/server/dispatch.server.ts");
const { apiQuotas } = await import("../src/features/api/server/quota.server.ts");
const { applyOwnProfileChange, readOwnProfile } =
  await import("../src/features/members/server/member-admin.functions.ts");
const { removeStoredMemberPhoto, storeMemberPhoto } =
  await import("../src/features/members/server/member-photo.functions.ts");
const { readPublicMember } =
  await import("../src/features/members/server/public-members.functions.ts");
const { contentImageAccess } =
  await import("../src/features/rich-text/server/content-images.server.ts");
const { collectContentImages } =
  await import("../src/features/rich-text/server/content-image-gc.server.ts");
const { readPhoto } = await import("../src/features/members/server/media.server.ts");
const { websiteDb } = await import("../src/server/db.server.ts");
const { default: sharp } = await import("sharp");

const db = websiteDb();
const run = randomUUID().slice(0, 8);
const people = {
  me: { id: randomUUID(), subject: randomUUID(), roles: ["website:member"] },
  other: { id: randomUUID(), subject: randomUUID(), roles: ["website:member"] },
};

function tokenFor(person) {
  const value = `profile-api-${person.subject}`;
  state.tokens.set(value, {
    active: true,
    sub: person.subject,
    client_id: "hsulab-cli",
    aud: resource,
    iss: issuer,
    exp: Math.floor(Date.now() / 1000) + 300,
    email: `${person.subject}@hsulab.test`,
    email_verified: true,
    name: `Profile ${person.subject.slice(0, 6)}`,
    hsulab_roles: person.roles,
  });
  return value;
}
/** The identity the cookie path (server functions) builds for the same account. */
const identityOf = (person) => ({
  state: "authenticated",
  issuer,
  subject: person.subject,
  roles: person.roles.map((role) => role.slice(8)),
  member: { id: person.id, displayName: "x", title: null },
});

async function request(person, method, path, init = {}) {
  apiQuotas.write.reset();
  const response = await apiV1Response(
    new Request(`${origin}/api/v1${path}`, {
      method,
      ...init,
      headers: { authorization: `Bearer ${tokenFor(person)}`, ...init.headers },
    }),
    "203.0.113.40",
  );
  return { status: response.status, body: await response.json() };
}
const call = (person, method, path, body) =>
  request(
    person,
    method,
    path,
    body === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  );
function form(bytes, fields = {}) {
  const data = new FormData();
  data.set("file", new File([bytes], "photo.jpg", { type: "image/jpeg" }));
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}
const jpeg = (width, height) =>
  sharp({ create: { width, height, channels: 3, background: "#3a5" } })
    .jpeg()
    .toBuffer();

after(async () => {
  try {
    const ids = Object.values(people).map((person) => person.id);
    for (const person of Object.values(people))
      for (const kind of ["avatar", "portrait"])
        await removeStoredMemberPhoto(identityOf(person), { memberId: person.id, kind }).catch(
          () => undefined,
        );
    await db.contentAudit.deleteMany({ where: { contentId: { in: ids } } });
    await db.contentImageUse.deleteMany({
      where: { subjectKind: "member", subjectId: { in: ids } },
    });
    await db.contentImage.updateMany({
      where: { uploaderId: { in: ids } },
      data: { orphanedAt: new Date(0) },
    });
    await collectContentImages(new Date(), 500);
    await db.member.deleteMany({ where: { id: { in: ids } } });
  } finally {
    hooks.deregister();
    await db.$disconnect();
  }
});

test("members read and change only their own profile, through the API and the web alike", async () => {
  await db.member.createMany({
    data: Object.entries(people).map(([name, person]) => ({
      id: person.id,
      slug: `profile-api-${name}-${run}`,
      displayName: `Profile ${name}`,
      bio: name === "me" ? "Old <plain> bio\nsecond line" : null,
      centralIssuer: issuer,
      centralSubject: person.subject,
    })),
  });

  const read = await call(people.me, "GET", "/profile");
  assert.equal(read.status, 200);
  assert.equal(read.body.id, people.me.id);
  assert.equal(read.body.url, null, "not listed yet");
  assert.equal(read.body.bioHtml, "<p>Old &lt;plain&gt; bio<br>second line</p>");
  assert.deepEqual(read.body.photos, { avatar: null, portrait: null });
  assert.deepEqual(read.body.works, { publications: [], posts: [] });

  // A subset of fields; the rest stay as they are and null clears one.
  const saved = await call(people.me, "PATCH", "/profile", {
    version: read.body.version,
    title: "PhD student",
    officeEn: "Room 501",
    websiteUrl: "https://me.example.edu",
  });
  assert.deepEqual(saved, { status: 200, body: { id: people.me.id, version: 2 } });
  const cleared = await call(people.me, "PATCH", "/profile", { version: 2, officeEn: null });
  assert.equal(cleared.status, 200);
  const after2 = await call(people.me, "GET", "/profile");
  assert.equal(after2.body.displayName, "Profile me");
  assert.equal(after2.body.title, "PhD student");
  assert.equal(after2.body.officeEn, null);
  assert.equal(after2.body.websiteUrl, "https://me.example.edu");
  const audit = await db.contentAudit.findMany({
    where: { contentId: people.me.id, action: "self-update" },
  });
  assert.equal(audit.length, 2);
  assert.ok(audit.every((entry) => entry.actorSubject === people.me.subject));

  // Stale versions, unknown or derived fields and bad values are refused.
  assert.equal(
    (await call(people.me, "PATCH", "/profile", { version: 1, title: "x" })).status,
    409,
  );
  for (const body of [
    { version: 3, memberId: people.other.id, title: "x" },
    { version: 3, bio: "plain" },
    { version: 3, isListed: true },
    { version: 3, displayName: "" },
    { version: 3, websiteUrl: "javascript:alert(1)" },
  ])
    assert.equal(
      (await call(people.me, "PATCH", "/profile", body)).status,
      400,
      JSON.stringify(body),
    );

  // Another member's token edits only that member; there is no way to name someone else.
  const theirs = await call(people.other, "PATCH", "/profile", { version: 1, title: "Postdoc" });
  assert.equal(theirs.status, 200);
  assert.equal((await call(people.me, "GET", "/profile")).body.title, "PhD student");
  assert.equal((await call(people.other, "GET", "/profile")).body.title, "Postdoc");

  // The web's server-only function is the same implementation (whole-profile payload).
  const web = await applyOwnProfileChange(identityOf(people.me), {
    version: 3,
    displayName: "Profile me",
    title: "PhD student",
    bio: null,
    researchInterests: "Imaging",
  });
  assert.equal(web.version, 4);
  assert.equal((await readOwnProfile(identityOf(people.me))).researchInterests, "Imaging");

  // Unauthenticated and unknown tokens.
  const anonymous = await apiV1Response(new Request(`${origin}/api/v1/profile`), "203.0.113.40");
  assert.equal(anonymous.status, 401);
});

test("biography images use the content upload path and need alt text to save", async () => {
  const mine = await request(people.me, "POST", "/media", { body: form(await jpeg(800, 400)) });
  assert.equal(mine.status, 201);
  const theirs = await request(people.other, "POST", "/media", {
    body: form(await jpeg(600, 600)),
  });
  assert.equal(theirs.status, 201);
  const { version } = (await call(people.me, "GET", "/profile")).body;
  const img = (id, alt) => `<img src="/media/content/${id}"${alt ? ` alt="${alt}"` : ""}>`;

  const noAlt = await call(people.me, "PATCH", "/profile", {
    version,
    bioHtml: `<p>Hello</p>${img(mine.body.id)}`,
  });
  assert.equal(noAlt.status, 422);
  assert.equal(noAlt.body.error, "alt_required");
  assert.deepEqual(noAlt.body.details.images, [
    { field: "bioHtml", id: mine.body.id, position: 1 },
  ]);
  // Someone else's private upload cannot be placed.
  const borrowed = await call(people.me, "PATCH", "/profile", {
    version,
    bioHtmlEn: `<p>Hi</p>${img(theirs.body.id, "Their figure")}`,
  });
  assert.equal(borrowed.status, 422);
  assert.equal(borrowed.body.error, "content_rejected");
  assert.equal(borrowed.body.details.removed[0].reason, "unavailable");

  const saved = await call(people.me, "PATCH", "/profile", {
    version,
    bioHtml: `<p>Hello</p>${img(mine.body.id, "Our lab")}`,
  });
  assert.equal(saved.status, 200);
  const stored = (await call(people.me, "GET", "/profile")).body.bioHtml;
  assert.match(
    stored,
    /<img src="\/media\/content\/[^"]+" alt="Our lab" width="800" height="400">/,
  );
  const uses = await db.contentImageUse.findMany({ where: { imageId: mine.body.id } });
  assert.deepEqual(
    uses.map((use) => [use.subjectKind, use.subjectId]),
    [["member", people.me.id]],
  );

  // Private until the profile is listed; then visitors see it on the public page.
  assert.equal(await contentImageAccess(mine.body.id, null), null);
  await db.member.update({ where: { id: people.me.id }, data: { isListed: true } });
  assert.equal((await contentImageAccess(mine.body.id, null))?.public, true);
  const page = await readPublicMember(`profile-api-me-${run}`);
  assert.match(page.bioHtml, /<img [^>]*alt="Our lab"[^>]*loading="lazy"/);
  assert.equal(
    (await call(people.me, "GET", "/profile")).body.url,
    `/zh/members/profile-api-me-${run}`,
  );

  // Clearing the biography releases the image for the 24-hour cleanup.
  const next = (await call(people.me, "GET", "/profile")).body.version;
  assert.equal(
    (await call(people.me, "PATCH", "/profile", { version: next, bioHtml: null })).status,
    200,
  );
  assert.equal(await db.contentImageUse.count({ where: { imageId: mine.body.id } }), 0);
  const image = await db.contentImage.findUnique({ where: { id: mine.body.id } });
  assert.ok(image.orphanedAt, "unused again");
});

test("photos: set with or without a crop, remove; never someone else's", async () => {
  const wide = await jpeg(1600, 800);
  const centred = await request(people.me, "POST", "/profile/photos/avatar", { body: form(wide) });
  assert.equal(centred.status, 200);
  assert.equal(centred.body.kind, "avatar");
  assert.match(centred.body.url, new RegExp(`^/media/members/${people.me.id}/avatar\\?t=\\d+$`));
  const avatar = await sharp(Buffer.from(await readPhoto(people.me.id, "avatar"))).metadata();
  assert.deepEqual([avatar.format, avatar.width, avatar.height], ["webp", 512, 512]);

  const cropped = await request(people.me, "POST", "/profile/photos/portrait", {
    body: form(wide, { crop: JSON.stringify({ x: 0.1, y: 0, width: 0.3, height: 1 }) }),
  });
  assert.equal(cropped.status, 200);
  const profile = (await call(people.me, "GET", "/profile")).body;
  assert.ok(profile.photos.avatar && profile.photos.portrait);

  for (const fields of [
    { crop: "{" },
    { crop: '{"x":2,"y":0,"width":1,"height":1}' },
    { memberId: people.other.id },
  ])
    assert.equal(
      (await request(people.me, "POST", "/profile/photos/avatar", { body: form(wide, fields) }))
        .status,
      400,
      JSON.stringify(fields),
    );
  const svg = await request(people.me, "POST", "/profile/photos/avatar", {
    body: form(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
  });
  assert.equal(svg.status, 415);
  assert.equal((await call(people.me, "POST", "/profile/photos/selfie/remove", {})).status, 400);

  // The shared service refuses another member's photo even when named directly.
  await assert.rejects(
    storeMemberPhoto(identityOf(people.other), {
      memberId: people.me.id,
      kind: "avatar",
      crop: null,
      bytes: wide,
    }),
    (error) => error.code === "FORBIDDEN",
  );
  await assert.rejects(
    removeStoredMemberPhoto(identityOf(people.other), { memberId: people.me.id, kind: "avatar" }),
    (error) => error.code === "FORBIDDEN",
  );

  const removed = await call(people.me, "POST", "/profile/photos/avatar/remove", {});
  assert.deepEqual(removed, { status: 200, body: { kind: "avatar" } });
  assert.equal((await call(people.me, "GET", "/profile")).body.photos.avatar, null);
  const actions = (
    await db.contentAudit.findMany({ where: { contentId: people.me.id }, select: { action: true } })
  ).map((entry) => entry.action);
  for (const action of ["avatar-set", "portrait-set", "avatar-remove"])
    assert.ok(actions.includes(action));
});
