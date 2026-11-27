import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, beforeEach, test } from "node:test";

// The real handler and permission helpers; Start, the session and the database are stubbed.
const key = Symbol.for("edit-access-test");
const state = { session: false, identity: null, identityCalls: 0, queries: [], headers: {} };
globalThis[key] = state;
const stateSource = 'const state = globalThis[Symbol.for("edit-access-test")];';
const stubs = {
  "@tanstack/react-start": `export function createServerOnlyFn(fn) { return fn; } export function createServerFn() { let schema; return { validator(value) { schema = value; return this; }, handler(fn) { return (args) => fn({ data: schema.parse(args?.data) }); } }; }`,
  "@tanstack/react-start/server": `${stateSource} export function setResponseHeader(name, value) { state.headers[name] = value; }`,
  "./identity.server": `${stateSource}
    export async function hasWebsiteSession() { return state.session; }
    export async function currentIdentity() { state.identityCalls++; return state.identity; }`,
  // member-1 authors blog post "own-post-1" and output "own-output-1".
  "@/server/db.server": `${stateSource}
    const authored = new Set(["postAuthor:own-post-1", "publicationAuthor:own-output-1"]);
    const table = (name, key) => ({ count: async ({ where }) => {
      state.queries.push(name);
      const kindOk = name !== "postAuthor" || where.post?.kind === "BLOG";
      return kindOk && authored.has(name + ":" + where[key]) && where.memberId === "member-1" ? 1 : 0;
    } });
    export function websiteDb() {
      return { postAuthor: table("postAuthor", "postId"), publicationAuthor: table("publicationAuthor", "publicationId") };
    }`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/auth/server/edit-access.functions.ts") && specifier in stubs)
      return { url: `edit-access-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("edit-access-test:"))
      return { format: "module", source: stubs[url.slice(17)], shortCircuit: true };
    return next(url, context);
  },
});
const { getEditAccess } = await import("../src/features/auth/server/edit-access.functions.ts");
after(() => {
  hooks.deregister();
  delete globalThis[key];
});
beforeEach(() => {
  Object.assign(state, {
    session: true,
    identity: null,
    identityCalls: 0,
    queries: [],
    headers: {},
  });
});

const signedIn = (roles, member = { id: "member-1" }) => ({
  state: "authenticated",
  issuer: "https://portal.invalid",
  subject: "subject-1",
  roles,
  member,
});
const targets = [
  { kind: "blog", id: "own-post-1" },
  { kind: "blog", id: "other-post" },
  { kind: "news", id: "some-news-1" },
  { kind: "publication", id: "own-output-1" },
  { kind: "publication", id: "other-output" },
  { kind: "profile", id: "member-1" },
  { kind: "profile", id: "member-2" },
  { kind: "member", id: "member-2" },
];
const ask = (list = targets) => getEditAccess({ data: { targets: list } });

test("anonymous visitors get no pencil without reaching identity or the database", async () => {
  state.session = false;
  assert.deepEqual(
    await ask(),
    targets.map(() => false),
  );
  assert.equal(state.identityCalls, 0);
  assert.deepEqual(state.queries, []);
  assert.equal(state.headers["Cache-Control"], "private, no-store");
});

test("sessions without a linked member, without a role, or during an outage are denied", async () => {
  for (const identity of [
    null,
    { state: "unavailable" },
    signedIn(["admin"], null),
    signedIn([]),
  ]) {
    state.identity = identity;
    assert.deepEqual(
      await ask(),
      targets.map(() => false),
    );
  }
  assert.deepEqual(state.queries, []);
  assert.equal(state.headers["Cache-Control"], "private, no-store");
});

test("members edit their own blog posts, outputs and profile only", async () => {
  state.identity = signedIn(["member"]);
  assert.deepEqual(await ask(), [true, false, false, true, false, true, false, false]);
});

test("editors edit any post, news and output, but only their own profile", async () => {
  state.identity = signedIn(["editor"]);
  assert.deepEqual(await ask(), [true, true, true, true, true, true, false, false]);
  assert.deepEqual(state.queries, [], "editors need no authorship lookup");
});

test("administrators also edit any member", async () => {
  state.identity = signedIn(["admin"]);
  assert.deepEqual(await ask(), [true, true, true, true, true, true, false, true]);
});

test("a failed lookup hides the pencil instead of failing the page", async () => {
  state.identity = signedIn(["member"]);
  const realPush = state.queries.push;
  state.queries.push = () => {
    throw new Error("database down");
  };
  try {
    assert.deepEqual(
      await ask([
        { kind: "blog", id: "own-post-1" },
        { kind: "profile", id: "member-1" },
      ]),
      [false, true],
    );
  } finally {
    state.queries.push = realPush;
  }
});

test("targets are validated before anything runs", () => {
  for (const data of [
    { targets: [] },
    { targets: Array.from({ length: 9 }, () => targets[0]) },
    { targets: [{ kind: "page", id: "own-post-1" }] },
    { targets: [{ kind: "blog", id: "bad id!" }] },
    { targets: [{ kind: "blog", id: "own-post-1", extra: true }] },
  ])
    assert.throws(() => getEditAccess({ data }));
  assert.equal(state.identityCalls, 0);
});
