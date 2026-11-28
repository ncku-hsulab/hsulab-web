import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { afterEach, mock, test } from "node:test";
import {
  isUntrackedPath,
  trackerConfig,
  trackerScript,
} from "../src/features/analytics/lib/tracker.ts";
import { fillDays, reportWindow, trafficStats } from "../src/features/analytics/lib/report.ts";
import { cached, clearCache } from "../src/features/analytics/server/cache.server.ts";
import { trafficReport, umamiSettings } from "../src/features/analytics/server/umami.server.ts";
import {
  assertion,
  searchConsoleSettings,
  searchReport,
} from "../src/features/analytics/server/search-console.server.ts";

afterEach(() => {
  mock.restoreAll();
  clearCache();
});

const websiteId = "0b6f3f5e-3c1a-4d2b-9a7e-1f2e3d4c5b6a";

test("tracker turns on only with a valid id and a same-origin or HTTPS script", () => {
  const env = { UMAMI_WEBSITE_ID: websiteId, WEBSITE_PUBLIC_ORIGIN: "https://hsulab.net" };
  assert.deepEqual(trackerConfig({ ...env, UMAMI_SCRIPT_URL: "/_hl/s.js" }), {
    src: "/_hl/s.js",
    websiteId,
    domain: "hsulab.net",
  });
  assert.equal(
    trackerConfig({ ...env, UMAMI_SCRIPT_URL: "https://stats.example.org/s.js" })?.domain,
    "hsulab.net",
  );
  assert.equal(trackerConfig({ ...env, UMAMI_SCRIPT_URL: "http://stats.example.org/s.js" }), null);
  assert.equal(trackerConfig({ ...env, UMAMI_SCRIPT_URL: "//evil.test/s.js" }), null);
  assert.equal(trackerConfig({ ...env, UMAMI_SCRIPT_URL: "javascript:alert(1)" }), null);
  assert.equal(
    trackerConfig({ ...env, UMAMI_SCRIPT_URL: "/_hl/s.js", UMAMI_WEBSITE_ID: "x" }),
    null,
  );
  assert.equal(trackerConfig({ UMAMI_SCRIPT_URL: "/_hl/s.js", UMAMI_WEBSITE_ID: websiteId }), null);
  assert.equal(trackerConfig({}), null);

  const script = trackerScript({ src: "/_hl/s.js", websiteId, domain: "hsulab.net" });
  assert.equal(script.defer, true);
  // Do Not Track browsers are counted (2026-11-28); vitals come from the tracker itself.
  assert.equal(script["data-do-not-track"], undefined);
  assert.equal(script["data-performance"], "true");
  assert.equal(script["data-domains"], "hsulab.net");
  assert.equal(script["data-exclude-search"], "true");
});

test("private paths are never counted", () => {
  for (const path of [
    "/workspace",
    "/workspace/content?kind=blog&id=1",
    "https://hsulab.net/workspace/analytics",
    "/login?returnTo=/workspace",
    "/access",
    "/auth/callback",
    "/calendar-feed/token",
    "not a url",
  ])
    assert.equal(isUntrackedPath(path), true, path);
  for (const path of [
    "/",
    "/zh",
    "/en/research",
    "https://hsulab.net/zh/members/a",
    "/zh/workspaces",
  ])
    assert.equal(isUntrackedPath(path), false, path);
});

test("report windows follow Taipei calendar days", () => {
  // 2026-11-26 01:30 in Taipei is still 11-25 in UTC.
  const now = Date.parse("2026-11-25T17:30:00Z");
  const window = reportWindow(7, now);
  assert.equal(window.days.length, 7);
  assert.equal(window.days.at(-1), "2026-11-26");
  assert.equal(window.days[0], "2026-11-20");
  assert.equal(window.startAt, Date.parse("2026-11-19T16:00:00Z"));
  assert.equal(window.endAt, now);
  assert.deepEqual(
    fillDays(
      ["2026-11-25", "2026-11-26"],
      [{ day: "2026-11-26 00:00:00", values: { a: 2 } }],
      ["a", "b"],
    ),
    [
      { day: "2026-11-25", a: 0, b: 0 },
      { day: "2026-11-26", a: 2, b: 0 },
    ],
  );
  assert.deepEqual(
    trafficStats({ pageviews: 0, visitors: 0, visits: 0, bounces: 0, totaltime: 0 }),
    {
      pageviews: 0,
      visitors: 0,
      visits: 0,
      bounceRate: 0,
      averageVisit: 0,
    },
  );
});

test("cache shares one request and expires failures quickly", async () => {
  let calls = 0;
  const load = async () => ++calls;
  assert.deepEqual(
    await Promise.all([cached("a", 60_000, load), cached("a", 60_000, load)]),
    [1, 1],
  );
  assert.equal(calls, 1);
  let now = Date.now();
  mock.method(Date, "now", () => now);
  await assert.rejects(cached("b", 60_000, () => Promise.reject(new Error("down"))));
  await assert.rejects(cached("b", 60_000, async () => 1));
  now += 21_000;
  assert.equal(await cached("b", 60_000, async () => 2), 2);
  // An empty report is reused only briefly, so the first events appear within seconds.
  const empty = (value) => value.length === 0;
  assert.deepEqual(await cached("c", 300_000, async () => [], empty), []);
  assert.deepEqual(await cached("c", 300_000, async () => ["late"], empty), []);
  now += 21_000;
  assert.deepEqual(await cached("c", 300_000, async () => ["new"], empty), ["new"]);
  now += 60_000;
  assert.deepEqual(await cached("c", 300_000, async () => ["newer"], empty), ["new"]);
});

test("Umami settings report exactly what is missing", () => {
  assert.deepEqual(umamiSettings({}), {
    missing: ["UMAMI_API_URL", "UMAMI_API_USERNAME", "UMAMI_API_PASSWORD", "UMAMI_WEBSITE_ID"],
  });
  assert.deepEqual(
    umamiSettings({
      UMAMI_API_URL: "ftp://x",
      UMAMI_API_USERNAME: "u",
      UMAMI_API_PASSWORD: "p",
      UMAMI_WEBSITE_ID: websiteId,
    }),
    { missing: ["UMAMI_API_URL"] },
  );
});

test("Umami report signs in once, renews an expired token and fills the series", async () => {
  const settings = umamiSettings({
    UMAMI_API_URL: "http://umami.internal:3000/",
    UMAMI_API_USERNAME: "website-reader",
    UMAMI_API_PASSWORD: "secret",
    UMAMI_WEBSITE_ID: websiteId,
  });
  let logins = 0;
  let expired = true;
  const seen = [];
  mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/auth/login") {
      logins++;
      assert.deepEqual(JSON.parse(init.body), { username: "website-reader", password: "secret" });
      return Response.json({ token: `t${logins}` });
    }
    assert.match(init.headers.Authorization, /^Bearer t\d$/);
    if (expired && init.headers.Authorization === "Bearer t1") {
      expired = false;
      return new Response("", { status: 401 });
    }
    seen.push(url);
    const path = url.pathname.replace(`/api/websites/${websiteId}`, "");
    if (path === "/stats")
      return Response.json({
        pageviews: 12,
        visitors: "4",
        visits: 5,
        bounces: 2,
        totaltime: 600,
        comparison: { pageviews: 6, visitors: 2, visits: 2, bounces: 1, totaltime: 100 },
      });
    if (path === "/pageviews")
      return Response.json({
        pageviews: [{ x: "2026-11-26 00:00:00", y: 12 }],
        sessions: [{ x: "2026-11-26 00:00:00", y: 4 }],
      });
    return new Response("", { status: 404 });
  });
  const report = await trafficReport(settings, 7, Date.parse("2026-11-26T04:00:00Z"));
  assert.equal(logins, 2);
  assert.equal(report.stats.pageviews, 12);
  assert.equal(report.stats.visitors, 4);
  assert.equal(report.stats.bounceRate, 0.4);
  assert.equal(report.stats.averageVisit, 120);
  assert.equal(report.previous.pageviews, 6);
  assert.equal(report.daily.length, 7);
  assert.deepEqual(report.daily.at(-1), { day: "2026-11-26", pageviews: 12, visitors: 4 });
  const series = seen.find((url) => url.pathname.endsWith("/pageviews"));
  assert.equal(series.searchParams.get("timezone"), "Asia/Taipei");
  assert.equal(series.searchParams.get("unit"), "day");
  // Dimension lists moved to the detailed views; the overview reads two endpoints.
  assert.deepEqual(seen.map((url) => url.pathname.split("/").at(-1)).sort(), [
    "pageviews",
    "stats",
  ]);
});

test("Umami failures surface as errors instead of partial numbers", async () => {
  const settings = umamiSettings({
    UMAMI_API_URL: "http://umami-down.internal:3000",
    UMAMI_API_USERNAME: "u",
    UMAMI_API_PASSWORD: "p",
    UMAMI_WEBSITE_ID: websiteId,
  });
  mock.method(globalThis, "fetch", async (input) =>
    String(input).endsWith("/api/auth/login")
      ? Response.json({ token: "t" })
      : Response.json({ nope: 1 }),
  );
  await assert.rejects(trafficReport(settings, 30));
});

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const keyPem = privateKey.export({ type: "pkcs8", format: "pem" });
const account = JSON.stringify({
  type: "service_account",
  client_email: "reader@hsulab.iam.gserviceaccount.com",
  private_key: keyPem,
  token_uri: "https://oauth2.googleapis.com/token",
});

test("Search Console settings accept raw or base64 key files and Domain properties", () => {
  assert.deepEqual(searchConsoleSettings({}), {
    missing: ["GSC_SERVICE_ACCOUNT_JSON", "GSC_SITE_URL"],
  });
  const raw = searchConsoleSettings({
    GSC_SERVICE_ACCOUNT_JSON: account,
    GSC_SITE_URL: "sc-domain:hsulab.net",
  });
  assert.equal(raw.clientEmail, "reader@hsulab.iam.gserviceaccount.com");
  const encoded = searchConsoleSettings({
    GSC_SERVICE_ACCOUNT_JSON: Buffer.from(account).toString("base64"),
    GSC_SITE_URL: "https://hsulab.net/",
  });
  assert.equal(encoded.siteUrl, "https://hsulab.net/");
  assert.deepEqual(
    searchConsoleSettings({ GSC_SERVICE_ACCOUNT_JSON: "{bad", GSC_SITE_URL: "hsulab.net" }),
    { missing: ["GSC_SERVICE_ACCOUNT_JSON", "GSC_SITE_URL"] },
  );
});

test("Search Console assertion is a verifiable read-only RS256 JWT", () => {
  const settings = searchConsoleSettings({
    GSC_SERVICE_ACCOUNT_JSON: account,
    GSC_SITE_URL: "sc-domain:hsulab.net",
  });
  const jwt = assertion(settings, Date.parse("2026-11-26T00:00:00Z"));
  const [header, claims, signature] = jwt.split(".");
  assert.ok(
    createVerify("RSA-SHA256")
      .update(`${header}.${claims}`)
      .verify(publicKey, signature, "base64url"),
  );
  const body = JSON.parse(Buffer.from(claims, "base64url").toString());
  assert.equal(body.scope, "https://www.googleapis.com/auth/webmasters.readonly");
  assert.equal(body.aud, "https://oauth2.googleapis.com/token");
  assert.equal(body.exp - body.iat, 3600);
});

test("Search Console report queries the encoded property and tolerates a sitemap failure", async () => {
  const settings = searchConsoleSettings({
    GSC_SERVICE_ACCOUNT_JSON: account,
    GSC_SITE_URL: "sc-domain:hsulab.net",
  });
  const bodies = [];
  mock.method(globalThis, "fetch", async (input, init) => {
    const url = String(input);
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(
        new URLSearchParams(init.body).get("grant_type"),
        "urn:ietf:params:oauth:grant-type:jwt-bearer",
      );
      return Response.json({ access_token: "g", expires_in: 3600 });
    }
    assert.equal(init.headers.Authorization, "Bearer g");
    assert.ok(
      url.startsWith(
        "https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Ahsulab.net/",
      ),
    );
    if (url.endsWith("/sitemaps")) return new Response("", { status: 403 });
    const body = JSON.parse(init.body);
    bodies.push(body);
    const dimension = body.dimensions[0];
    if (!dimension)
      return Response.json({ rows: [{ clicks: 3, impressions: 40, ctr: 0.075, position: 8.2 }] });
    if (dimension === "date")
      return Response.json({
        rows: [{ keys: ["2026-11-24"], clicks: 1, impressions: 10, ctr: 0.1, position: 9 }],
      });
    return Response.json({
      rows: [{ keys: ["hsulab"], clicks: 2, impressions: 20, ctr: 0.1, position: 1.5 }],
    });
  });
  const report = await searchReport(settings, 7, Date.parse("2026-11-26T04:00:00Z"));
  assert.deepEqual(report.totals, { clicks: 3, impressions: 40, ctr: 0.075, position: 8.2 });
  assert.equal(report.daily.find((day) => day.day === "2026-11-24").impressions, 10);
  assert.equal(report.queries[0].key, "hsulab");
  assert.deepEqual(report.sitemaps, []);
  assert.ok(
    bodies.every((body) => body.startDate === "2026-11-20" && body.endDate === "2026-11-26"),
  );
});
