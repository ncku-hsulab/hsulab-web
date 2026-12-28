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
  vitalsReport,
  eventsReport,
  pageDetailReport,
  pagesReport,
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
    kind: null,
    label: "成果",
    lang: "zh",
  });
  assert.deepEqual(staticRef("/"), { path: "/", kind: null, label: "首頁", lang: null });
  assert.deepEqual(staticRef("/wp-login.php"), {
    path: "/wp-login.php",
    kind: null,
    label: null,
    lang: null,
  });
  // Detail pages say what they are before their name: 「成員 · …」.
  assert.equal(staticRef("/en/members/a").kind, "成員");
  assert.equal(staticRef("/zh/publications/p").kind, "研究成果");
  assert.equal(staticRef("/zh/blogs/b").kind, "文章");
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
      { ...staticRef(path), label: path === "/en/members/a" ? "Member A" : staticRef(path).label },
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
    if (path === "/journeys")
      return [
        { items: ["/zh", null], count: 9 },
        { items: ["/zh", "/en/members/a", null], count: 2 },
      ];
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
    page: { path: "/zh", kind: null, label: "首頁", lang: "zh" },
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
  // 頁面 and 路徑 are one view: the journeys come with the pages, labelled.
  assert.deepEqual(report.journeys, [
    {
      steps: [
        { path: "/zh", kind: null, label: "首頁", lang: "zh" },
        { path: "/en/members/a", kind: "成員", label: "Member A", lang: "en" },
      ],
      count: 2,
    },
  ]);
  const journeys = seen.find((url) => url.pathname.endsWith("/journeys"));
  assert.equal(journeys.searchParams.get("steps"), "3");
});

test("events, page detail and realtime read bounded Umami lists", async () => {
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
      if (key === "read:started") return [{ value: "/zh/news/a", total: 6 }];
      if (key === "read:finished") return [{ value: "/zh/news/a", total: 2 }];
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
    if (path === "/events/series")
      return [
        { x: "open", t: "2026-11-25T00:00:00Z", y: 3 },
        { x: "open", t: "2026-11-26T00:00:00Z", y: 2 },
      ];
    if (path === "/api/realtime/" + websiteId)
      return { urls: { "/zh": 3, "/zh/": 1 }, countries: { TW: 2 }, events: [{ sessionId: "s" }] };
  });
  const now = Date.parse("2026-11-26T04:00:00Z");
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
  const open = events.series.find((row) => row.name === "open");
  assert.equal(open.days.length, 30);
  assert.deepEqual(open.days.slice(-2), [
    { day: "2026-11-25", value: 3 },
    { day: "2026-11-26", value: 2 },
  ]);
  assert.deepEqual(events.series.find((row) => row.name === "read").days.at(-1), {
    day: "2026-11-26",
    value: 0,
  });
  assert.deepEqual(events.reading, [
    {
      page: { path: "/zh/news/a", kind: "消息", label: null, lang: "zh" },
      started: 6,
      finished: 2,
    },
  ]);

  const detail = await pageDetailReport(settings, 7, "/zh/news/a", labeler, now);
  assert.equal(detail.stats.averageVisit, 20);
  assert.ok(detail.read);
  // Reads in a dialog count for the item too, through its `started`/`finished` target.
  assert.deepEqual(detail.reading, { started: 6, finished: 2 });
  const filtered = seen.filter((url) => url.searchParams.get("path") === "/zh/news/a");
  assert.ok(filtered.some((url) => url.pathname.endsWith("/performance/stats")));
  assert.ok(filtered.some((url) => url.pathname.endsWith("/event-data/values")));

  const realtime = await realtimeReport(settings, labeler, now);
  // Session ids in Umami's realtime answer never reach the page.
  assert.deepEqual(realtime, {
    visitors: 2,
    pages: [{ page: { path: "/zh", kind: null, label: "首頁", lang: "zh" }, value: 4 }],
    countries: [{ label: "TW", value: 2 }],
    at: now,
  });
});

test("sub-tabs keep the analytics page mounted; other pages still remount on new deps", async () => {
  const { routeViewKey } = await import("../src/features/workspace/lib/route-static-data.ts");
  const analytics = (search) => ({
    id: `/workspace/analytics${JSON.stringify(search)}`,
    routeId: "/workspace/analytics",
    staticData: { stableView: true },
  });
  // Regression (v0.1.42): the match id changes with ?view=, which replayed the summary chart.
  assert.equal(
    routeViewKey(analytics({ days: 30, view: "events" })),
    routeViewKey(analytics({ days: 30, view: "vitals" })),
  );
  const editor = (id) => ({
    id: `/workspace/content{"id":"${id}"}`,
    routeId: "/workspace/content",
    staticData: {},
  });
  assert.notEqual(routeViewKey(editor("a")), routeViewKey(editor("b")));
  assert.equal(routeViewKey(undefined), undefined);
});

test("events raised before the deferred tracker runs are sent once it arrives", async () => {
  // Regression (v0.1.42): a short article's read events fired before window.umami existed.
  const sent = [];
  globalThis.window = {};
  globalThis.location = { pathname: "/zh/news/a" };
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { track } = await import("../src/features/analytics/lib/events.ts");
    track("read", { depth: 25, type: "post", target: "/zh/news/a", started: "/zh/news/a" });
    track("read", { depth: 50, type: "post", target: "/zh/news/a", finished: undefined });
    assert.equal(sent.length, 0);
    window.umami = { track: async (name, data) => void sent.push([name, data]) };
    mock.timers.tick(300);
    assert.deepEqual(sent, [
      [
        "read",
        {
          page: "/zh/news/a",
          depth: 25,
          type: "post",
          target: "/zh/news/a",
          started: "/zh/news/a",
        },
      ],
      ["read", { page: "/zh/news/a", depth: 50, type: "post", target: "/zh/news/a" }],
    ]);
    track("share", { method: "apa" });
    assert.equal(sent.length, 3);
  } finally {
    mock.timers.reset();
    delete globalThis.window;
    delete globalThis.location;
  }
});

test("vitals rank measured paths after null groups and preserve a real zero CLS", async () => {
  const p = { p50: 1, p75: 5752, p95: 8000 };
  fakeUmami((path, q) => {
    if (path === "/performance/stats")
      return { count: 17, lcp: p, inp: p, cls: p, fcp: p, ttfb: p };
    if (path === "/performance/metrics")
      return [
        ...Array.from({ length: 10 }, () => ({
          name: "/empty",
          count: 0,
          p50: null,
          p75: null,
          p95: null,
        })),
        { name: "/zh", count: 3, ...(q.get("metric") === "cls" ? { p50: 0, p75: 0, p95: 0 } : p) },
        { name: "/en", count: 1, p50: 1, p75: 10, p95: 20 },
      ].slice(0, Number(q.get("limit")));
  });
  const report = await vitalsReport(settings, 7, labeler);
  assert.deepEqual(
    report.pages.lcp.map((x) => x.p75),
    [5752, 10],
  );
  assert.deepEqual(
    report.pages.cls.map((x) => x.p75),
    [10, 0],
  );
  assert.equal(report.devices.length, 2);
});
