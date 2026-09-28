import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, test, mock } from "node:test";

// Exercise the real handlers without a Start server or database. Imports are
// replaced only for this module; Zod validation and crypto remain real.
const key = Symbol.for("page-view-test");
const state = {
  writes: 0,
  reads: 0,
  ip: undefined,
  identity: null,
  fail: false,
  wait: null,
  headers: {},
};
globalThis[key] = state;
const stateSource = 'const state = globalThis[Symbol.for("page-view-test")];';
const stubs = {
  "@tanstack/react-start": `export function createServerFn() { let schema; return { validator(value) { schema = value; return this; }, handler(fn) { return (args) => fn({data: schema ? schema.parse(args?.data) : undefined}); } }; }`,
  "@tanstack/react-start/server": `${stateSource} export function getRequestIP(options) { if(options.xForwardedFor !== false) throw Error('Forwarded IPs must stay disabled'); return state.ip; } export function setResponseHeader(name,value) { state.headers[name]=value; }`,
  "@/features/auth/server/identity.server": `${stateSource} export async function currentIdentity() { return state.identity; }`,
  "@/server/db.server": `${stateSource} export function websiteDb() { return { pageViewDaily: { async upsert() { state.writes++; if(state.fail) throw Error('database unavailable'); if(state.wait) await state.wait; }, async groupBy(query) { state.reads++; return query.by[0] === 'day' ? [{day:new Date('2026-09-01T00:00:00Z'),_sum:{views:4}}] : [{section:'/',_sum:{views:4}}]; } } }; }`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.includes("/src/features/site/server/page-views.functions.ts") &&
      specifier in stubs
    )
      return { url: `page-view-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("page-view-test:"))
      return { format: "module", source: stubs[url.slice(15)], shortCircuit: true };
    return next(url, context);
  },
});
let now = 0;
mock.method(performance, "now", () => now);
const { recordPageView, getPageViews } =
  await import("../src/features/site/server/page-views.functions.ts");
const record = (section = "/") => recordPageView({ data: { section } });
after(() => {
  hooks.deregister();
  mock.restoreAll();
  delete globalThis[key];
});

test("native address quota spans sections, and missing IP falls back to a bounded section cap", async () => {
  state.ip = "192.0.2.1";
  for (let i = 0; i < 30; i++) await record(i % 2 ? "news" : "/");
  assert.equal(state.writes, 10);
  state.ip = "192.0.2.2";
  await record();
  assert.equal(state.writes, 11);
  state.ip = undefined;
  for (let i = 0; i < 200; i++) await record();
  assert.equal(state.writes, 65); // 60 home writes and 5 news writes.
  assert.equal(state.headers["Cache-Control"], "no-store");
  now = 59_999;
  await record();
  assert.equal(state.writes, 65);
  now = 60_000;
  state.ip = "192.0.2.1";
  for (let i = 0; i < 20; i++) await record();
  assert.equal(state.writes, 75);
});

test("address churn cannot bypass the section cap; failed writes consume quota", async () => {
  now += 60_000;
  const before = state.writes;
  state.fail = true;
  for (let i = 0; i < 1000; i++) {
    state.ip = `2001:db8::${i.toString(16)}`;
    assert.deepEqual(await record("members"), { ok: true });
  }
  assert.equal(state.writes - before, 60);
  state.fail = false;
  assert.throws(() => record("attacker-controlled-section"));
  assert.equal(state.writes - before, 60);
});

test("concurrent calls do not queue writes, including across a window reset", async () => {
  now += 60_000;
  state.ip = undefined;
  let release;
  state.wait = new Promise((resolve) => {
    release = resolve;
  });
  const before = state.writes;
  const pending = record("research");
  await Promise.all(Array.from({ length: 100 }, () => record("research")));
  now += 60_000;
  await record("research");
  assert.equal(state.writes - before, 1);
  release();
  await pending;
  state.wait = null;
  await record("research");
  assert.equal(state.writes - before, 2);
});

test("aggregate reads remain limited to authenticated linked administrators", async () => {
  for (const identity of [
    null,
    { state: "unavailable" },
    { state: "authenticated", member: { id: "member" }, roles: [] },
    { state: "authenticated", member: null, roles: ["admin"] },
  ]) {
    state.identity = identity;
    assert.deepEqual(await getPageViews(), { sections: [], daily: [] });
  }
  assert.equal(state.reads, 0);
  state.identity = { state: "authenticated", member: { id: "admin" }, roles: ["admin"] };
  assert.deepEqual(await getPageViews(), {
    sections: [{ section: "/", views: 4 }],
    daily: [{ day: "2026-09-01", views: 4 }],
  });
  assert.equal(state.reads, 2);
  assert.equal(state.headers["Cache-Control"], "private, no-store");
});
