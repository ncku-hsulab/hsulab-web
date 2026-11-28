import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { classifyLink, searchBucket } from "../src/features/analytics/lib/events.ts";
import {
  consentLifetimeSeconds,
  parseConsent,
  serializeConsent,
  visitorCookie,
  visitorIdFrom,
} from "../src/features/analytics/lib/consent.ts";
import { filterPayload } from "../src/features/analytics/lib/tracker.ts";
import {
  normalizeJourneys,
  readFunnel,
  vitalRating,
} from "../src/features/analytics/lib/insights.ts";
import { isReadablePath, pathTarget, staticRef } from "../src/features/analytics/lib/page-ref.ts";
import { umamiSettings } from "../src/features/analytics/server/umami.server.ts";
import {
  eventsReport,
  pageDetailReport,
  pagesReport,
  pathsReport,
  realtimeReport,
} from "../src/features/analytics/server/umami-insights.server.ts";

afterEach(() => mock.restoreAll());

const page = "https://hsulab.net/zh/publications";

test("links classify into outbound, download, contact, booking and open events", () => {
  assert.deepEqual(classifyLink("https://doi.org/10.1/abc?utm_source=x#y", page), {
    name: "outbound",
    data: { host: "doi.org", link: "doi.org/10.1/abc" },
  });
  assert.deepEqual(classifyLink("https://arxiv.org/pdf/2501.1.pdf?download=1", page), {
    name: "download",
    data: { file: "arxiv.org/pdf/2501.1.pdf", type: "pdf" },
  });
  assert.deepEqual(classifyLink("/brand/logo.svg", page), {
    name: "download",
    data: { file: "/brand/logo.svg", type: "svg" },
  });
  assert.deepEqual(classifyLink("/zh/brand/kit", page, { download: true }), {
    name: "download",
    data: { file: "/zh/brand/kit", type: "file" },
  });
  // The address itself is never recorded.
  assert.deepEqual(classifyLink("mailto:someone@example.org", page), {
    name: "contact",
    data: { method: "email" },
  });
  assert.deepEqual(classifyLink("tel:+886", page), { name: "contact", data: { method: "phone" } });
  assert.deepEqual(classifyLink("/workspace/calendar?member=a", page), {
    name: "booking",
    data: { target: "/workspace/calendar" },
  });
  assert.deepEqual(classifyLink("/zh/publications/2025-a?x=1", page), {
    name: "open",
    data: { type: "publication", target: "/zh/publications/2025-a" },
  });
  assert.equal(classifyLink("/en/members/a-b", page)?.data.type, "member");
  assert.equal(classifyLink("/zh/blogs/series/s1", page)?.data.type, "series");
  assert.equal(classifyLink("/zh/blogs/post-1", page)?.data.type, "blog");
  assert.equal(classifyLink("/zh/news/n", page)?.data.type, "news");
  assert.equal(classifyLink("/zh/pages/join", page)?.data.type, "page");
  // Ordinary navigation, the series index and same-page anchors are not events.
  for (const href of [
    "/zh/members",
    "/zh/blogs/series",
    "#top",
    "/zh/publications?type=x",
    "javascript:void(0)",
  ])
    assert.equal(classifyLink(href, page), null, href);
  assert.equal(searchBucket(0), "0");
  assert.equal(searchBucket(9), "1-9");
  assert.equal(searchBucket(10), "10+");
});

test("consent is remembered for 13 months and the id cookie is first-party and Lax", () => {
  const now = Date.parse("2026-11-28T00:00:00Z");
  assert.equal(parseConsent(serializeConsent("granted", now), now), "granted");
  assert.equal(parseConsent(serializeConsent("denied", now), now + 86400_000), "denied");
  assert.equal(parseConsent(serializeConsent("granted", now), now + 396 * 86400_000), null);
  for (const stored of [null, "", "yes", "{}", '{"choice":"maybe","at":1}', "[1]"])
    assert.equal(parseConsent(stored, now), null, String(stored));
  const id = "0b6f3f5e-3c1a-4d2b-9a7e-1f2e3d4c5b6a";
  assert.equal(visitorIdFrom(`a=1; hl_vid=${id}; b=2`), id);
  assert.equal(visitorIdFrom("hl_vid=not-an-id"), null);
  assert.equal(visitorIdFrom("x_hl_vid=" + id), null);
  assert.equal(
    visitorCookie(id, true),
    `hl_vid=${id}; Path=/; Max-Age=${consentLifetimeSeconds}; SameSite=Lax; Secure`,
  );
  assert.equal(consentLifetimeSeconds, 395 * 86400);
});

test("payloads carry the visitor id only with consent, and private paths never leave", () => {
  const view = { url: "/zh", referrer: "/workspace/content", id: "stale" };
  assert.deepEqual(filterPayload("event", view, null), { url: "/zh", referrer: "" });
  assert.deepEqual(filterPayload("event", view, "abc"), { url: "/zh", referrer: "", id: "abc" });
  assert.equal(filterPayload("identify", { url: "/zh" }, null), null);
  assert.equal(filterPayload("performance", { url: "/workspace/analytics" }, "abc"), null);
  assert.equal(filterPayload("event", null, "abc"), null);
});

test("paths name their public page; unknown paths keep the path", () => {
  assert.deepEqual(pathTarget("/en/members/bo-an-chen/"), {
    kind: "member",
    lang: "en",
    slug: "bo-an-chen",
  });
  assert.deepEqual(pathTarget("/zh/blogs/series/s"), { kind: "series", lang: "zh", slug: "s" });
  assert.deepEqual(staticRef("/zh/publications"), {
    path: "/zh/publications",
    label: "成果",
    lang: "zh",
  });
  assert.deepEqual(staticRef("/"), { path: "/", label: "首頁", lang: null });
  assert.deepEqual(staticRef("/wp-login.php"), { path: "/wp-login.php", label: null, lang: null });
  assert.equal(isReadablePath("/zh/news/a"), true);
  assert.equal(isReadablePath("/zh/members/a"), false);
});

test("journeys, reading funnels and vitals ratings", () => {
  assert.deepEqual(
    normalizeJourneys([
      { items: ["/zh", null, null], count: 5 },
      { items: ["/zh", "/zh/members", null], count: 2 },
      { items: ["/zh", "/zh/members", null, null], count: 3 },
      { items: ["/en", "/zh", "/zh/news/a", null], count: 4 },
    ]),
    [
      { steps: ["/zh", "/zh/members"], count: 5 },
      { steps: ["/en", "/zh", "/zh/news/a"], count: 4 },
    ],
  );
  assert.deepEqual(
    readFunnel(10, [
      { value: "25", total: 8 },
      { value: "100", total: 3 },
    ]),
    {
      views: 10,
      steps: [
        { depth: 25, count: 8 },
        { depth: 50, count: 0 },
        { depth: 75, count: 0 },
        { depth: 100, count: 3 },
      ],
    },
  );
  assert.equal(vitalRating("lcp", 2500), "good");
  assert.equal(vitalRating("lcp", 2501), "needs-improvement");
  assert.equal(vitalRating("inp", 501), "poor");
  assert.equal(vitalRating("cls", 0.1), "good");
  assert.equal(vitalRating("cls", 0.26), "poor");
});

const websiteId = "0b6f3f5e-3c1a-4d2b-9a7e-1f2e3d4c5b6a";
const settings = umamiSettings({
  UMAMI_API_URL: "http://umami.internal:3000",
  UMAMI_API_USERNAME: "u",
  UMAMI_API_PASSWORD: "p",
  UMAMI_WEBSITE_ID: websiteId,
});

/** Umami 3.5 answers in the shapes the deployed server returned when probed. */
function fakeUmami(routes) {
  const seen = [];
  mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/auth/login") return Response.json({ token: "t" });
    seen.push(url);
    const path = url.pathname.replace(`/api/websites/${websiteId}`, "");
    const answer = routes(path, url.searchParams);
    return answer === undefined ? new Response("", { status: 404 }) : Response.json(answer);
  });
  return seen;
}

const labeler = async (paths) =>
  new Map(
    [...paths].map((path) => [
      path,
      {
        path,
        label: path === "/en/members/a" ? "Member A" : staticRef(path).label,
        lang: staticRef(path).lang,
      },
    ]),
  );

test("pages report measures visit numbers per page and labels every row", async () => {
  const seen = fakeUmami((path, query) => {
    if (path === "/metrics/expanded")
      return [
        { name: "/zh", pageviews: "10", visitors: 4, visits: 5, bounces: 0, totaltime: 0 },
        { name: "/en/members/a", pageviews: "3", visitors: 2, visits: 2, bounces: 0, totaltime: 0 },
      ];
    if (path === "/metrics")
      return query.get("type") === "entry" ? [{ x: "/zh", y: 4 }] : [{ x: "/en/members/a/", y: 2 }];
    if (path === "/stats") {
      const zh = query.get("path") === "/zh";
      const totals = {
        pageviews: 1,
        visitors: 1,
        visits: zh ? 5 : 2,
        bounces: zh ? 1 : 2,
        totaltime: zh ? 500 : 20,
      };
      return { ...totals, comparison: totals };
    }
  });
  const report = await pagesReport(settings, 7, labeler, Date.parse("2026-11-26T04:00:00Z"));
  assert.deepEqual(report.pages[0], {
    page: { path: "/zh", label: "首頁", lang: "zh" },
    views: 10,
    visitors: 4,
    visits: 5,
    bounceRate: 0.2,
    averageVisit: 100,
    entries: 4,
    exits: 0,
  });
  assert.equal(report.pages[1].page.label, "Member A");
  assert.equal(report.pages[1].exits, 2);
  assert.equal(seen.filter((url) => url.pathname.endsWith("/stats")).length, 2);
});

test("paths, events, page detail and realtime read bounded Umami lists", async () => {
  const seen = fakeUmami((path, query) => {
    if (path === "/metrics") {
      const type = query.get("type");
      if (type === "event")
        return [
          { x: "read", y: 2 },
          { x: "open", y: 5 },
        ];
      if (type === "path")
        return [
          { x: "/zh/news/a", y: 8 },
          { x: "/zh", y: 20 },
        ];
      return [{ x: "/zh", y: 3 }];
    }
    if (path === "/journeys")
      return [
        { items: ["/zh", null], count: 9 },
        { items: ["/zh", "/en/members/a", null], count: 2 },
      ];
    if (path === "/event-data/values") {
      const key = `${query.get("eventName")}:${query.get("propertyName")}`;
      if (key === "read:depth")
        return [
          { value: "25", total: 6 },
          { value: 100, total: 2 },
        ];
      if (key === "open:target") return [{ value: "/en/members/a", total: 3 }];
      return [];
    }
    if (path === "/stats") {
      const totals = { pageviews: 8, visitors: 3, visits: 4, bounces: 1, totaltime: 80 };
      return { ...totals, comparison: totals };
    }
    if (path === "/pageviews") return { pageviews: [], sessions: [] };
    if (path === "/performance/stats") {
      const p = { p50: 1, p75: 2, p95: 3 };
      return { count: 1, lcp: p, inp: p, cls: p, fcp: p, ttfb: p };
    }
    if (path === "/active") return { visitors: 2 };
    if (path === "/api/realtime/" + websiteId)
      return { urls: { "/zh": 3, "/zh/": 1 }, countries: { TW: 2 }, events: [{ sessionId: "s" }] };
  });
  const now = Date.parse("2026-11-26T04:00:00Z");
  const paths = await pathsReport(settings, 30, labeler, now);
  assert.deepEqual(paths.journeys, [
    {
      steps: [
        { path: "/zh", label: "首頁", lang: "zh" },
        { path: "/en/members/a", label: "Member A", lang: "en" },
      ],
      count: 2,
    },
  ]);
  const journeys = seen.find((url) => url.pathname.endsWith("/journeys"));
  assert.equal(journeys.searchParams.get("steps"), "3");

  const events = await eventsReport(settings, 30, labeler, now);
  assert.deepEqual(events.totals, [
    { label: "open", value: 5 },
    { label: "read", value: 2 },
  ]);
  assert.deepEqual(events.read, {
    views: 8,
    steps: [
      { depth: 25, count: 6 },
      { depth: 50, count: 0 },
      { depth: 75, count: 0 },
      { depth: 100, count: 2 },
    ],
  });
  assert.equal(events.opens[0].page.label, "Member A");

  const detail = await pageDetailReport(settings, 7, "/zh/news/a", labeler, now);
  assert.equal(detail.stats.averageVisit, 20);
  assert.ok(detail.read);
  const filtered = seen.filter((url) => url.searchParams.get("path") === "/zh/news/a");
  assert.ok(filtered.some((url) => url.pathname.endsWith("/performance/stats")));
  assert.ok(filtered.some((url) => url.pathname.endsWith("/event-data/values")));

  const realtime = await realtimeReport(settings, labeler, now);
  // Session ids in Umami's realtime answer never reach the page.
  assert.deepEqual(realtime, {
    visitors: 2,
    pages: [{ page: { path: "/zh", label: "首頁", lang: "zh" }, value: 4 }],
    countries: [{ label: "TW", value: 2 }],
    at: now,
  });
});
