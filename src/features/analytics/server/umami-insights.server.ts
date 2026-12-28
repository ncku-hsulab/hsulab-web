import { z } from "zod";
import {
  fillDays,
  reportWindow,
  trafficStats,
  type RangeDays,
} from "@/features/analytics/lib/report";
import {
  normalizeJourneys,
  readFunnel,
  type AudienceReport,
  type EventsReport,
  type PageDetailReport,
  type PageRow,
  type PagesReport,
  type RankedPage,
  type RealtimeReport,
  type VitalsReport,
  type VitalsSummary,
} from "@/features/analytics/lib/insights";
import { isReadablePath, normalizePath, staticRef } from "@/features/analytics/lib/page-ref";
import type { PathLabeler } from "./page-labels.server";
import {
  count,
  get,
  metricsSchema,
  pageviewsSchema,
  ranked,
  statsSchema,
  type UmamiSettings,
} from "./umami.server";

/**
 * The detailed traffic views, read from Umami 3.5's API (checked against the deployed
 * 3.5.0 OpenAPI document). Every list is bounded; per-page visit numbers are measured for
 * the top pages only, a few requests at a time.
 */

const timezone = "Asia/Taipei";
const pageLimit = 30;
const measuredPages = 30;

const expandedSchema = z.array(
  z.object({ name: z.string().nullable(), pageviews: count, visitors: count, visits: count }),
);
const valuesSchema = z.array(z.object({ value: z.coerce.string(), total: count }));
const journeysSchema = z.array(z.object({ items: z.array(z.string().nullable()), count }));
const percentiles = z.object({
  p50: z.coerce.number(),
  p75: z.coerce.number(),
  p95: z.coerce.number(),
});
const performanceStatsSchema = z.object({
  count,
  lcp: percentiles,
  inp: percentiles,
  cls: percentiles,
  fcp: percentiles,
  ttfb: percentiles,
});
// Umami orders empty groups first. Validate nulls before numeric coercion can turn them into 0.
const percentileValue = z.coerce.number().nonnegative().nullable();
const performanceRowsSchema = z
  .array(
    z.object({
      name: z.string().nullable(),
      count,
      p50: percentileValue,
      p75: percentileValue,
      p95: percentileValue,
    }),
  )
  .transform((rows) =>
    rows.flatMap(({ name, count, p50, p75, p95 }) =>
      count > 0 && p50 !== null && p75 !== null && p95 !== null
        ? [{ name, count, p50, p75, p95 }]
        : [],
    ),
  );
const activeSchema = z.object({ visitors: count });
const eventSeriesSchema = z.array(z.object({ x: z.string(), t: z.string(), y: count }));
const realtimeSchema = z.object({
  urls: z.record(z.string(), count).catch({}),
  countries: z.record(z.string(), count).catch({}),
});

type Range = { startAt: number; endAt: number };
const rangeOf = (days: RangeDays, now: number): Range => {
  const window = reportWindow(days, now);
  return { startAt: window.startAt, endAt: window.endAt };
};

const metric = async (
  settings: UmamiSettings,
  range: Range,
  type: string,
  limit = 10,
  filters: Record<string, string> = {},
) => metricsSchema.parse(await get(settings, "/metrics", { ...range, ...filters, type, limit }));

const values = async (
  settings: UmamiSettings,
  range: Range,
  eventName: string,
  propertyName: string,
  filters: Record<string, string> = {},
) =>
  valuesSchema
    .parse(
      await get(settings, "/event-data/values", { ...range, ...filters, eventName, propertyName }),
    )
    .sort((a, b) => b.total - a.total);

const valueRanks = (rows: z.infer<typeof valuesSchema>, limit = 10) =>
  rows.slice(0, limit).map((row) => ({ label: row.value, value: row.total }));

/** Runs `task` over `items`, at most `width` at a time. */
async function inBatches<T, R>(items: T[], width: number, task: (item: T) => Promise<R>) {
  const results: R[] = [];
  for (let index = 0; index < items.length; index += width)
    results.push(...(await Promise.all(items.slice(index, index + width).map(task))));
  return results;
}

const pathOf = (value: string | null) => normalizePath(value || "/");

/** Ranked paths with labels; one path may appear with and without a trailing slash. */
function rankPages(
  rows: { label: string; value: number }[],
  labels: Map<string, ReturnType<typeof staticRef>>,
  limit = 10,
): RankedPage[] {
  const merged = new Map<string, number>();
  for (const row of rows) {
    const path = pathOf(row.label);
    merged.set(path, (merged.get(path) ?? 0) + row.value);
  }
  return [...merged]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([path, value]) => ({ page: labels.get(path) ?? staticRef(path), value }));
}

export async function pagesReport(
  settings: UmamiSettings,
  days: RangeDays,
  label: PathLabeler,
  now = Date.now(),
): Promise<PagesReport> {
  const range = rangeOf(days, now);
  const [expanded, entries, exits, journeys] = await Promise.all([
    get(settings, "/metrics/expanded", { ...range, type: "path", limit: pageLimit }).then((value) =>
      expandedSchema.parse(value),
    ),
    metric(settings, range, "entry", 100),
    metric(settings, range, "exit", 100),
    get(settings, "/journeys", { ...range, steps: 3, timezone }).then((value) =>
      normalizeJourneys(journeysSchema.parse(value), 20),
    ),
  ]);
  // Umami 3.5's expanded rows report zero bounces and time for paths, so the visit numbers
  // come from the summary filtered to each page: visits that include that page.
  const measured = await inBatches(expanded.slice(0, measuredPages), 5, async (row) =>
    statsSchema.parse(await get(settings, "/stats", { ...range, path: row.name ?? "/" })),
  );
  const entryCounts = new Map<string, number>();
  for (const row of entries)
    entryCounts.set(pathOf(row.x), (entryCounts.get(pathOf(row.x)) ?? 0) + row.y);
  const exitCounts = new Map<string, number>();
  for (const row of exits)
    exitCounts.set(pathOf(row.x), (exitCounts.get(pathOf(row.x)) ?? 0) + row.y);
  const labels = await label([
    ...expanded.map((row) => pathOf(row.name)),
    ...journeys.flatMap((journey) => journey.steps.map(pathOf)),
  ]);
  const pages: PageRow[] = expanded.map((row, index) => {
    const path = pathOf(row.name);
    const stats = measured[index] ? trafficStats(measured[index]) : null;
    return {
      page: labels.get(path) ?? staticRef(path),
      views: row.pageviews,
      visitors: row.visitors,
      visits: row.visits,
      bounceRate: stats ? stats.bounceRate : null,
      averageVisit: stats ? stats.averageVisit : null,
      entries: entryCounts.get(path) ?? 0,
      exits: exitCounts.get(path) ?? 0,
    };
  });
  return {
    days,
    pages,
    journeys: journeys.map((journey) => ({
      steps: journey.steps.map((step) => labels.get(pathOf(step)) ?? staticRef(pathOf(step))),
      count: journey.count,
    })),
  };
}

export async function audienceReport(
  settings: UmamiSettings,
  days: RangeDays,
  now = Date.now(),
): Promise<AudienceReport> {
  const range = rangeOf(days, now);
  const load = (type: string) => metric(settings, range, type, 10).then(ranked);
  // Two rounds of six, so one report never opens a dozen requests at once.
  const [countries, cities, languages, devices, browsers, os] = await Promise.all(
    ["country", "city", "language", "device", "browser", "os"].map(load),
  );
  const [screens, referrers, channels, utmSources, utmMediums, utmCampaigns] = await Promise.all(
    ["screen", "referrer", "channel", "utmSource", "utmMedium", "utmCampaign"].map(load),
  );
  return {
    days,
    countries: countries ?? [],
    cities: cities ?? [],
    languages: languages ?? [],
    devices: devices ?? [],
    browsers: browsers ?? [],
    os: os ?? [],
    screens: screens ?? [],
    referrers: referrers ?? [],
    channels: channels ?? [],
    utmSources: utmSources ?? [],
    utmMediums: utmMediums ?? [],
    utmCampaigns: utmCampaigns ?? [],
  };
}

/** Views of the article and publication pages among the top paths. */
async function readableViews(settings: UmamiSettings, range: Range) {
  const paths = await metric(settings, range, "path", 500);
  return paths.filter((row) => isReadablePath(pathOf(row.x))).reduce((sum, row) => sum + row.y, 0);
}

export async function eventsReport(
  settings: UmamiSettings,
  days: RangeDays,
  label: PathLabeler,
  now = Date.now(),
): Promise<EventsReport> {
  const range = rangeOf(days, now);
  const [
    totals,
    outbound,
    outboundSources,
    downloads,
    opens,
    openTypes,
    shares,
    searches,
    contacts,
    languages,
    bookings,
    depths,
    views,
    series,
    started,
    finished,
  ] = await Promise.all([
    metric(settings, range, "event", 20).then((rows) =>
      ranked(rows).sort((a, b) => b.value - a.value),
    ),
    values(settings, range, "outbound", "link"),
    values(settings, range, "outbound", "page"),
    values(settings, range, "download", "file"),
    values(settings, range, "open", "target"),
    values(settings, range, "open", "type"),
    values(settings, range, "share", "method"),
    values(settings, range, "search", "results"),
    values(settings, range, "contact", "method"),
    values(settings, range, "language", "to"),
    values(settings, range, "booking", "page"),
    values(settings, range, "read", "depth"),
    readableViews(settings, range),
    get(settings, "/events/series", { ...range, unit: "day", timezone, limit: 20 }).then((value) =>
      eventSeriesSchema.parse(value),
    ),
    values(settings, range, "read", "started"),
    values(settings, range, "read", "finished"),
  ]);
  const labels = await label(
    [...outboundSources, ...opens, ...bookings, ...started.slice(0, 20)].map((row) =>
      pathOf(row.value),
    ),
  );
  const window = reportWindow(days, now);
  const names = [...new Set([...totals.map((row) => row.label), ...series.map((row) => row.x)])];
  const finishedBy = new Map(finished.map((row) => [pathOf(row.value), row.total]));
  const pageRanks = (rows: z.infer<typeof valuesSchema>) =>
    rankPages(
      rows.map((row) => ({ label: row.value, value: row.total })),
      labels,
    );
  return {
    days,
    totals,
    series: names.map((name) => ({
      name,
      days: fillDays(
        window.days,
        series
          .filter((row) => row.x === name)
          .map((row) => ({ day: row.t, values: { value: row.y } })),
        ["value"],
      ).map((day) => ({ day: day.day, value: day.value })),
    })),
    reading: started.slice(0, 10).map((row) => {
      const path = pathOf(row.value);
      return {
        page: labels.get(path) ?? staticRef(path),
        started: row.total,
        finished: finishedBy.get(path) ?? 0,
      };
    }),
    outbound: valueRanks(outbound),
    outboundSources: pageRanks(outboundSources),
    downloads: valueRanks(downloads),
    opens: pageRanks(opens),
    openTypes: valueRanks(openTypes),
    shares: valueRanks(shares),
    searches: valueRanks(searches),
    contacts: valueRanks(contacts),
    languages: valueRanks(languages),
    bookings: pageRanks(bookings),
    read: readFunnel(views, depths),
  };
}

async function performanceSummary(
  settings: UmamiSettings,
  range: Range,
  filters: Record<string, string> = {},
): Promise<VitalsSummary> {
  return performanceStatsSchema.parse(
    await get(settings, "/performance/stats", { ...range, ...filters, timezone }),
  );
}

export async function vitalsReport(
  settings: UmamiSettings,
  days: RangeDays,
  label: PathLabeler,
  now = Date.now(),
): Promise<VitalsReport> {
  const range = rangeOf(days, now);
  const rows = (type: string, name: string) =>
    get(settings, "/performance/metrics", {
      ...range,
      type,
      metric: name,
      limit: 500,
      timezone,
    }).then((value) => performanceRowsSchema.parse(value));
  const [summary, lcp, inp, cls, devices] = await Promise.all([
    performanceSummary(settings, range),
    rows("path", "lcp"),
    rows("path", "inp"),
    rows("path", "cls"),
    rows("device", "lcp"),
  ]);
  const slowest = (rows: typeof lcp) => rows.sort((a, b) => b.p75 - a.p75).slice(0, 10);
  const selected = [slowest(lcp), slowest(inp), slowest(cls)] as const;
  const labels = await label([...new Set(selected.flat().map((row) => pathOf(row.name)))]);
  const pages = (list: z.infer<typeof performanceRowsSchema>) =>
    list.map(({ name, ...rest }) => ({
      ...rest,
      page: labels.get(pathOf(name)) ?? staticRef(pathOf(name)),
    }));
  return {
    days,
    summary,
    pages: { lcp: pages(selected[0]), inp: pages(selected[1]), cls: pages(selected[2]) },
    devices: devices.map(({ name, ...rest }) => ({ ...rest, label: name ?? "" })),
  };
}

export async function pageDetailReport(
  settings: UmamiSettings,
  days: RangeDays,
  path: string,
  label: PathLabeler,
  now = Date.now(),
): Promise<PageDetailReport> {
  const window = reportWindow(days, now);
  const range = { startAt: window.startAt, endAt: window.endAt };
  const filter = { path };
  const readable = isReadablePath(path);
  const [stats, pageviews, entries, exits, referrers, vitals, depths, started, finished] =
    await Promise.all([
      get(settings, "/stats", { ...range, ...filter }).then((value) => statsSchema.parse(value)),
      get(settings, "/pageviews", { ...range, ...filter, unit: "day", timezone }).then((value) =>
        pageviewsSchema.parse(value),
      ),
      metric(settings, range, "entry", 100),
      metric(settings, range, "exit", 100),
      metric(settings, range, "referrer", 8, filter),
      performanceSummary(settings, range, filter),
      readable ? values(settings, range, "read", "depth", filter) : Promise.resolve(null),
      readable ? values(settings, range, "read", "started") : Promise.resolve(null),
      readable ? values(settings, range, "read", "finished") : Promise.resolve(null),
    ]);
  const reads = (rows: z.infer<typeof valuesSchema> | null) =>
    rows?.filter((row) => pathOf(row.value) === path).reduce((sum, row) => sum + row.total, 0) ?? 0;
  const labels = await label([path]);
  const countFor = (rows: z.infer<typeof metricsSchema>) =>
    rows.filter((row) => pathOf(row.x) === path).reduce((sum, row) => sum + row.y, 0);
  const trafficTotals = trafficStats(stats);
  return {
    days,
    page: labels.get(path) ?? staticRef(path),
    stats: trafficTotals,
    daily: fillDays(
      window.days,
      [
        ...pageviews.pageviews.map((point) => ({ day: point.x, values: { pageviews: point.y } })),
        ...pageviews.sessions.map((point) => ({ day: point.x, values: { visitors: point.y } })),
      ],
      ["pageviews", "visitors"],
    ),
    entries: countFor(entries),
    exits: countFor(exits),
    referrers: ranked(referrers),
    read: depths ? readFunnel(trafficTotals.pageviews, depths) : null,
    reading: readable ? { started: reads(started), finished: reads(finished) } : null,
    vitals,
  };
}

export async function realtimeReport(
  settings: UmamiSettings,
  label: PathLabeler,
  now = Date.now(),
): Promise<RealtimeReport> {
  const [active, recent] = await Promise.all([
    get(settings, "/active", {}).then((value) => activeSchema.parse(value)),
    get(settings, "/api/realtime/{websiteId}", { timezone }).then((value) =>
      realtimeSchema.parse(value),
    ),
  ]);
  const urls = Object.entries(recent.urls).map(([url, views]) => ({ label: url, value: views }));
  const labels = await label(urls.map((row) => pathOf(row.label)));
  return {
    visitors: active.visitors,
    pages: rankPages(urls, labels, 8),
    countries: Object.entries(recent.countries)
      .map(([code, visitors]) => ({ label: code, value: visitors }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8),
    at: now,
  };
}
