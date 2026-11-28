import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, test } from "node:test";

// The real handlers with the Start runtime and identity replaced; Zod stays real.
const key = Symbol.for("analytics-access-test");
const state = { identity: null, headers: {}, loads: 0 };
globalThis[key] = state;
const stateSource = 'const state = globalThis[Symbol.for("analytics-access-test")];';
const stubs = {
  "@tanstack/react-start": `export function createServerFn() { let schema; return { validator(value) { schema = value; return this; }, handler(fn) { return (args) => fn({data: schema ? schema.parse(args?.data) : args?.data}); } }; }`,
  "@tanstack/react-start/server": `${stateSource} export function setResponseHeader(name,value) { state.headers[name]=value; }`,
  "@/features/auth/server/identity.server": `${stateSource} export async function currentIdentity() { return state.identity; }`,
  "./umami.server": `${stateSource} export function umamiSettings(env) { return env.UMAMI_API_URL ? {url: env.UMAMI_API_URL, websiteId: "w"} : {missing: ["UMAMI_API_URL"]}; } export async function trafficReport(settings, days) { state.loads++; if (settings.url === "down") throw Error("Umami /stats failed (502)"); return {days}; }`,
  "./umami-insights.server": `${stateSource} export async function pagesReport(settings, days, label) { state.loads++; const labels = await label(["/zh"]); return {days, pages: [...labels.values()]}; } export async function audienceReport() {} export async function eventsReport() {} export async function vitalsReport() {} export async function pageDetailReport(settings, days, path) { state.loads++; return {days, path}; } export async function realtimeReport() { state.loads++; return {visitors: 1}; }`,
  "./page-labels.server": `export async function labelPaths(paths) { return new Map([...paths].map((path) => [path, {path, kind: null, label: "首頁", lang: "zh"}])); }`,
  "./search-console.server": `export function searchConsoleSettings() { return {missing: ["GSC_SERVICE_ACCOUNT_JSON", "GSC_SITE_URL"]}; } export async function searchReport() { throw Error("unused"); }`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.includes("/analytics/server/analytics.functions.ts") &&
      specifier in stubs
    )
      return { url: `analytics-access-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("analytics-access-test:"))
      return { format: "module", source: stubs[url.slice(22)], shortCircuit: true };
    return next(url, context);
  },
});
const { getTrafficReport, getSearchReport, getTrafficInsight, getPageDetail, getRealtime } =
  await import("../src/features/analytics/server/analytics.functions.ts");
const admin = { state: "authenticated", member: { id: "m" }, roles: ["admin"] };
after(() => {
  hooks.deregister();
  delete globalThis[key];
  delete process.env.UMAMI_API_URL;
});

test("only signed-in members with a profile read analytics, never cached", async () => {
  process.env.UMAMI_API_URL = "http://umami";
  for (const identity of [
    null,
    { state: "unavailable" },
    { state: "authenticated", member: null, roles: ["admin"] },
    { state: "authenticated", member: { id: "m" }, roles: [] },
  ]) {
    state.identity = identity;
    assert.deepEqual(await getTrafficReport({ data: { days: 7 } }), { state: "forbidden" });
    assert.deepEqual(await getSearchReport({ data: { days: 7 } }), { state: "forbidden" });
  }
  assert.equal(state.loads, 0);
  assert.equal(state.headers["Cache-Control"], "private, no-store");
});

test("every member level reads analytics (2026-11-28)", async () => {
  process.env.UMAMI_API_URL = "http://umami";
  for (const role of ["member", "editor", "admin"]) {
    state.identity = { state: "authenticated", member: { id: "m" }, roles: [role] };
    assert.deepEqual(await getTrafficReport({ data: { days: 90 } }), {
      state: "ready",
      report: { days: 90 },
    });
    assert.equal((await getRealtime()).state, "ready");
    assert.equal((await getTrafficInsight({ data: { days: 7, view: "pages" } })).state, "ready");
    assert.equal((await getPageDetail({ data: { days: 7, path: "/zh" } })).state, "ready");
    // Search Console is unconfigured here, but the member passes the check.
    assert.equal((await getSearchReport({ data: { days: 7 } })).state, "unconfigured");
  }
  state.loads = 0;
});

test("ranges are validated, results cached and outages reported without details", async () => {
  state.identity = admin;
  process.env.UMAMI_API_URL = "http://umami";
  assert.throws(() => getTrafficReport({ data: { days: 14 } }));
  assert.throws(() => getTrafficReport({ data: { days: "7" } }));
  assert.deepEqual(await getTrafficReport({ data: { days: 30 } }), {
    state: "ready",
    report: { days: 30 },
  });
  await getTrafficReport({ data: { days: 30 } });
  assert.equal(state.loads, 1);
  process.env.UMAMI_API_URL = "down";
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try {
    assert.deepEqual(await getTrafficReport({ data: { days: 7 } }), { state: "unavailable" });
  } finally {
    console.error = original;
  }
  assert.match(errors[0], /Umami \/stats failed \(502\)/);
  delete process.env.UMAMI_API_URL;
  assert.deepEqual(await getTrafficReport({ data: { days: 7 } }), {
    state: "unconfigured",
    missing: ["UMAMI_API_URL"],
  });
  assert.deepEqual(await getSearchReport({ data: { days: 90 } }), {
    state: "unconfigured",
    missing: ["GSC_SERVICE_ACCOUNT_JSON", "GSC_SITE_URL"],
  });
});

test("detailed views, page reports and realtime share the editor check and validation", async () => {
  process.env.UMAMI_API_URL = "http://umami";
  state.identity = { state: "authenticated", member: null, roles: ["member"] };
  state.loads = 0;
  assert.deepEqual(await getTrafficInsight({ data: { days: 7, view: "pages" } }), {
    state: "forbidden",
  });
  assert.deepEqual(await getPageDetail({ data: { days: 7, path: "/zh" } }), {
    state: "forbidden",
  });
  assert.deepEqual(await getRealtime(), { state: "forbidden" });
  assert.equal(state.loads, 0);

  state.identity = admin;
  assert.deepEqual(await getTrafficInsight({ data: { days: 7, view: "pages" } }), {
    state: "ready",
    report: {
      view: "pages",
      report: { days: 7, pages: [{ path: "/zh", kind: null, label: "首頁", lang: "zh" }] },
    },
  });
  assert.throws(() => getTrafficInsight({ data: { days: 7, view: "secrets" } }));
  assert.deepEqual(await getPageDetail({ data: { days: 30, path: "/zh/news/a/" } }), {
    state: "ready",
    report: { days: 30, path: "/zh/news/a" },
  });
  for (const path of ["https://evil.test/x", "//evil.test", "/zh?q=1", "zh", "/a b"])
    assert.throws(() => getPageDetail({ data: { days: 30, path } }), path);
  assert.deepEqual(await getRealtime(), { state: "ready", report: { visitors: 1 } });
  delete process.env.UMAMI_API_URL;
});
