import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, beforeEach, test } from "node:test";

// The real dispatcher, bearer resolution and workspace functions; Portal introspection and
// the identity bookkeeping writes are stubbed. Database-backed operations are covered by
// test/api-v1.integration.mjs.
const key = Symbol.for("api-v1-test");
const issuer = "http://localhost:3002";
const resource = "http://localhost:5173/api";
const state = { introspections: 0, tokens: new Map(), revoked: [] };
globalThis[key] = state;
Object.assign(process.env, {
  WEBSITE_OIDC_ISSUER: issuer,
  WEBSITE_PUBLIC_ORIGIN: "http://localhost:5173",
  WEBSITE_OIDC_CLIENT_ID: "website",
  WEBSITE_OIDC_CLIENT_SECRET: "a".repeat(32),
  WEBSITE_SESSION_SECRET: "b".repeat(32),
  WEBSITE_API_RESOURCE: resource,
});
const source = 'const state = globalThis[Symbol.for("api-v1-test")];';
const stubs = {
  "openid-client": `${source}
    export class WWWAuthenticateChallengeError extends Error { status = 401; }
    export class ResponseBodyError extends Error {}
    export const ClientSecretBasic = () => ({}); export const allowInsecureRequests = () => {};
    export async function discovery() { return {}; }
    export async function tokenIntrospection(config, token) {
      state.introspections++;
      return state.tokens.get(token) ?? { active: false };
    }`,
  "@/server/db.server": `${source} export function websiteDb() { return {
    member: { async findUnique({ where }) {
      const subject = where.centralIssuer_centralSubject.centralSubject;
      return { id: "member-" + subject, displayName: subject, title: null };
    } },
  }; }`,
  "./notification-email.server": "export async function syncNotificationEmail() { return 0; }",
  "./identity-status.server": `${source}
    export async function markIdentityRevoked(issuer, subject) { state.revoked.push(subject); return 1; }
    export async function clearIdentityRevoked() { return 0; }`,
  "./directory-sync.server":
    "export function scheduleCentralAccountSync() {} export async function fetchDirectory() { return []; }",
  "@/features/notifications/server/admin-recipients.server":
    "export async function syncNotifyLevel() { return 0; } export async function siteAdminIds() { return []; }",
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    // No module here reaches a real database: the stub answers any importer, so the result
    // never depends on DATABASE_URL being set (fresh clone, pre-push hook, CI).
    if (
      specifier === "@/server/db.server" ||
      (context.parentURL?.endsWith("/auth/server/identity.server.ts") && specifier in stubs)
    )
      return { url: `api-v1-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("api-v1-test:"))
      return { format: "module", source: stubs[url.slice(12)], shortCircuit: true };
    return next(url, context);
  },
});
const { apiV1Response } = await import("../src/features/api/server/dispatch.server.ts");
const { apiQuotas } = await import("../src/features/api/server/quota.server.ts");
const { renderContentPreview } =
  await import("../src/features/content/server/content-admin.functions.ts");
const policy = await import("../src/features/rich-text/lib/rich-html-policy.ts");
after(() => {
  hooks.deregister();
  delete globalThis[key];
});
beforeEach(() => {
  for (const quota of Object.values(apiQuotas)) quota.reset();
});

let serial = 0;
/** Registers an introspection answer and returns its token. */
function token(claims = {}, roles = ["website:member"]) {
  const value = `test-token-${++serial}-${"x".repeat(24)}`;
  state.tokens.set(value, {
    active: true,
    sub: `subject-${serial}`,
    client_id: "hsulab-cli",
    aud: resource,
    iss: issuer,
    exp: Math.floor(Date.now() / 1000) + 300,
    email: `user${serial}@hsulab.test`,
    email_verified: true,
    name: `User ${serial}`,
    hsulab_roles: roles,
    ...claims,
  });
  return value;
}

function call(path, { method = "GET", bearer, body, headers = {} } = {}) {
  const request = new Request(`http://localhost/api/v1${path}`, {
    method,
    headers: {
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
  });
  return apiV1Response(request, "203.0.113.10");
}
const json = async (response) => ({ status: response.status, body: await response.json() });

test("the rich-text schema is public, cacheable and generated from the sanitiser's rules", async () => {
  const response = await call("/rich-text/schema");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /^public/);
  const etag = response.headers.get("etag");
  const schema = await response.json();
  assert.deepEqual(Object.keys(schema).sort(), [
    "formats",
    "globalAttributes",
    "images",
    "inputTypes",
    "limits",
    "link",
    "styleProperties",
    "tags",
    "tiptap",
    "version",
  ]);
  assert.equal(etag, `"${schema.version}"`);
  assert.deepEqual(Object.keys(schema.tags).sort(), [...policy.richHtmlTagNames].sort());
  const attributes = new Set([
    ...schema.globalAttributes,
    ...Object.values(schema.tags).flatMap((tag) => tag.attributes),
  ]);
  assert.deepEqual([...attributes].sort(), [...policy.richHtmlAttributes].sort());
  assert.deepEqual(schema.formats, ["PLAIN", "RICH_HTML"]);
  assert.deepEqual(Object.keys(schema.styleProperties).sort(), [
    "background-color",
    "color",
    "text-align",
  ]);
  assert.deepEqual(schema.link.protocols, ["https:", "http:", "mailto:", "tel:"]);
  assert.deepEqual(schema.inputTypes, ["checkbox"]);
  assert.deepEqual(schema.limits, { bodyChars: 80_000, plainChars: 20_000 });
  assert.ok(schema.tiptap.nodes.includes("htmlBlock") && schema.tiptap.marks.includes("link"));
  const cached = await call("/rich-text/schema", { headers: { "if-none-match": etag } });
  assert.equal(cached.status, 304);
});

test("the served OpenAPI document is the committed one", async () => {
  const served = await (await call("/openapi.json")).json();
  const committed = JSON.parse(
    readFileSync(new URL("../openapi/website-api.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(served, committed);
  assert.equal(served.openapi, "3.1.0");
  assert.ok(served.paths["/api/v1/content/{kind}/{id}"].patch);
});

test("only a bearer token authenticates; cookies are ignored", async () => {
  const before = state.introspections;
  const missing = await call("/content");
  assert.equal(missing.status, 401);
  assert.equal((await missing.json()).error, "unauthorized");
  assert.match(missing.headers.get("www-authenticate"), /^Bearer realm=/);
  const cookie = await call("/content", {
    headers: { cookie: "hsulab_website_session_dev=anything" },
  });
  assert.equal(cookie.status, 401, "a session cookie is not a credential here");
  const malformed = await call("/content", { headers: { authorization: "Bearer a b" } });
  assert.equal(malformed.status, 401);
  assert.match(malformed.headers.get("www-authenticate"), /error="invalid_token"/);
  assert.equal((await call("/content", { headers: { authorization: "Basic abc" } })).status, 401);
  assert.equal(state.introspections, before, "nothing reached Portal");
  assert.equal(missing.headers.get("access-control-allow-origin"), null);
  assert.equal(missing.headers.get("set-cookie"), null);
});

test("inactive, foreign-audience, foreign-issuer and expired tokens are invalid", async () => {
  const preview = { body: "<p>hi</p>", bodyFormat: "RICH_HTML" };
  for (const claims of [
    { active: false },
    { aud: "https://portal.hsulab.test/api" },
    { aud: ["https://portal.hsulab.test/api"] },
    { iss: "https://evil.test" },
    { exp: Math.floor(Date.now() / 1000) - 1 },
    { exp: undefined },
    { sub: "" },
  ]) {
    const response = await call("/content/preview", {
      method: "POST",
      bearer: token(claims),
      body: preview,
    });
    assert.equal(response.status, 401, JSON.stringify(claims));
    assert.equal((await response.json()).error, "invalid_token");
  }
  const unknown = await call("/content/preview", {
    method: "POST",
    bearer: "never-issued-token-0123456789",
    body: preview,
  });
  assert.equal(unknown.status, 401);
});

test("a verified account without a website role is forbidden, and marked revoked", async () => {
  const response = await json(
    await call("/content/preview", {
      method: "POST",
      bearer: token({}, ["portal:admin"]),
      body: { body: "x", bodyFormat: "PLAIN" },
    }),
  );
  assert.deepEqual(response, { status: 403, body: { error: "forbidden" } });
  assert.equal(state.revoked.at(-1), `subject-${serial}`);
});

test("API previews reject anything the sanitiser would strip; the web editor keeps stripping", async () => {
  const bearer = token();
  const clean = await json(
    await call("/content/preview", {
      method: "POST",
      bearer,
      body: { body: '<p>A <a href="/publications">paper</a></p>', bodyFormat: "RICH_HTML" },
    }),
  );
  assert.equal(clean.status, 200);
  assert.equal(clean.body.html, '<p>A <a href="/publications">paper</a></p>');
  const dirty = '<p onclick="x()">A <a href="javascript:alert(1)">paper</a></p>';
  const rejected = await json(
    await call("/content/preview", {
      method: "POST",
      bearer,
      body: { body: dirty, bodyFormat: "RICH_HTML" },
    }),
  );
  assert.equal(rejected.status, 422);
  assert.equal(rejected.body.error, "content_rejected");
  assert.equal(rejected.body.details.field, "body");
  assert.deepEqual(rejected.body.details.removed, [
    { kind: "attribute", name: "onclick", path: "p[1]" },
    { kind: "attribute", name: "href", path: "p[1]/a[1]" },
  ]);
  const identity = {
    state: "authenticated",
    issuer,
    subject: "web",
    roles: ["member"],
    member: { id: "member-web", displayName: "Web", title: null },
  };
  assert.equal(
    (await renderContentPreview(identity, { body: dirty, bodyFormat: "RICH_HTML" })).html,
    "<p>A <a>paper</a></p>",
  );
  const before = state.introspections;
  await call("/content/preview", {
    method: "POST",
    bearer,
    body: { body: "x", bodyFormat: "PLAIN" },
  });
  assert.equal(state.introspections, before, "a verified token is reused from the cache");
});

test("validate lists every kind of removal and accepts its own output", async () => {
  const bearer = token();
  const body =
    '<p class="lead" style="color: red; position: fixed">Hi <font>old</font>' +
    '<a href="javascript:alert(1)">x</a> <a href="//evil.test">y</a></p>' +
    '<script>alert(1)</script><input type="text"><ul data-type="taskList"><li data-type="taskItem"><input type="checkbox" checked>done</li></ul>';
  const result = await json(
    await call("/rich-text/validate", {
      method: "POST",
      bearer,
      body: { body, bodyFormat: "RICH_HTML" },
    }),
  );
  assert.equal(result.status, 200);
  assert.equal(result.body.ok, false);
  const removed = result.body.removed.map((entry) => `${entry.kind}:${entry.name}`);
  for (const expected of [
    "attribute:class",
    "element:font",
    "element:script",
    "style:position",
    "link://evil.test",
    "element:input",
    "attribute:href",
  ])
    assert.ok(removed.includes(expected), `${expected} in ${removed.join(", ")}`);
  assert.ok(!removed.includes("style:color"), "allowed formatting is not reported");
  const again = await json(
    await call("/rich-text/validate", {
      method: "POST",
      bearer,
      body: { body: result.body.sanitized, bodyFormat: "RICH_HTML" },
    }),
  );
  assert.deepEqual(again.body.removed, [], "sanitised output passes unchanged");
  assert.equal(again.body.ok, true);
  const empty = await call("/rich-text/validate", {
    method: "POST",
    bearer,
    body: { body: "<p><br></p>", bodyFormat: "RICH_HTML" },
  });
  assert.equal(empty.status, 400);
  const plain = await json(
    await call("/rich-text/validate", {
      method: "POST",
      bearer,
      body: { body: "<b>kept as text</b>", bodyFormat: "PLAIN" },
    }),
  );
  assert.deepEqual(plain.body, { ok: true, sanitized: "<b>kept as text</b>", removed: [] });
});

test("routing, methods, bodies and query strings are validated before any work", async () => {
  const bearer = token();
  assert.equal((await json(await call("/nothing-here", { bearer }))).body.error, "not_found");
  assert.equal((await call("/content//x", { bearer })).status, 404);
  const method = await call("/content/preview", { bearer });
  assert.equal(method.status, 405);
  assert.equal(method.headers.get("allow"), "POST");
  const media = await call("/content/preview", {
    method: "POST",
    bearer,
    body: "{}",
    headers: { "content-type": "text/plain" },
  });
  assert.equal(media.status, 415);
  const broken = await call("/content/preview", { method: "POST", bearer, body: "{" });
  assert.equal(broken.status, 400);
  const large = await call("/content/preview", {
    method: "POST",
    bearer,
    body: JSON.stringify({ body: "x".repeat(1_100_000), bodyFormat: "PLAIN" }),
  });
  assert.equal(large.status, 413);
  const invalid = await json(
    await call("/content/preview", { method: "POST", bearer, body: { body: "", extra: 1 } }),
  );
  assert.equal(invalid.status, 400);
  assert.ok(invalid.body.details.issues.length > 0);
  const restated = await json(
    await call("/content/news/abcdefgh12", {
      method: "PATCH",
      bearer,
      body: { kind: "blog", version: 1 },
    }),
  );
  assert.equal(restated.status, 400);
  assert.match(restated.body.message, /kind/);
  assert.equal((await call("/content/bogus/abcdefgh12", { bearer })).status, 400);
  assert.equal((await call("/content?kind=other", { bearer })).status, 400);
  assert.equal((await call("/content?cursor=%%%", { bearer })).status, 400);
  assert.equal((await call("/content?unknown=1", { bearer })).status, 400);
  assert.equal((await call("/publications/doi", { bearer })).status, 400);
});

test("writes are limited per account and unknown tokens per client", async () => {
  const bearer = token();
  const preview = { method: "POST", bearer, body: { body: "x", bodyFormat: "PLAIN" } };
  for (let i = 0; i < 300; i++) assert.equal((await call("/content/preview", preview)).status, 200);
  const limited = await call("/content/preview", preview);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.ok((await limited.json()).retryAfter > 0);
  const other = await call("/content/preview", { ...preview, bearer: token() });
  assert.equal(other.status, 200, "another account has its own quota");

  for (let i = 0; i < 60; i++)
    await call("/content", { bearer: `unknown-token-${i}-${"y".repeat(20)}` });
  const flood = await call("/content", { bearer: `unknown-token-x-${"y".repeat(20)}` });
  assert.equal(flood.status, 429, "a client cannot make Portal check unlimited tokens");
});
