import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { hasLevel } from "@/features/auth/lib/website-level";
import { type SearchReport, type TrafficReport } from "@/features/analytics/lib/report";
import { cached } from "./cache.server";
import { searchConsoleSettings, searchReport } from "./search-console.server";
import { trafficReport, umamiSettings, type UmamiSettings } from "./umami.server";
import {
  audienceReport,
  eventsReport,
  pageDetailReport,
  pagesReport,
  realtimeReport,
  vitalsReport,
} from "./umami-insights.server";
import { labelPaths } from "./page-labels.server";
import {
  trafficViews,
  type AudienceReport,
  type EventsReport,
  type PageDetailReport,
  type PagesReport,
  type RealtimeReport,
  type VitalsReport,
} from "@/features/analytics/lib/insights";
import { normalizePath } from "@/features/analytics/lib/page-ref";

/** Member reads of Umami traffic and Search Console data; never writes. */

export type ReportResult<T> =
  | { state: "ready"; report: T }
  | { state: "unconfigured"; missing: string[] }
  | { state: "unavailable" }
  | { state: "forbidden" };

const days = z.union([z.literal(7), z.literal(30), z.literal(90)]);
const input = z.object({ days });
const ttl = 5 * 60_000;
/** Detailed views change as visitors act; two minutes keeps them close to live. */
const viewTtl = 2 * 60_000;

// Provider errors name only the call and status; credentials never appear in them.
const reason = (error: unknown) =>
  error instanceof Error ? error.message.slice(0, 200) : "unknown";

async function authorized() {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  // Every signed-in member reads analytics (2026-11-28); nothing here writes.
  return hasLevel(identityLevel(identity), "member");
}

export const getTrafficReport = createServerFn({ method: "GET" })
  .validator(input)
  .handler(async ({ data }): Promise<ReportResult<TrafficReport>> => {
    if (!(await authorized())) return { state: "forbidden" };
    const settings = umamiSettings(process.env);
    if ("missing" in settings) return { state: "unconfigured", missing: settings.missing };
    try {
      const key = `umami:${settings.url}:${settings.websiteId}:${data.days}`;
      return {
        state: "ready",
        report: await cached(
          key,
          ttl,
          () => trafficReport(settings, data.days),
          (report) => report.stats.pageviews === 0,
        ),
      };
    } catch (error) {
      console.error("Website analytics: Umami report unavailable:", reason(error));
      return { state: "unavailable" };
    }
  });

/** Names the pages Google shows in results, like every other page list here. */
async function withPageLabels(report: SearchReport): Promise<SearchReport> {
  const pathOf = (url: string) => {
    try {
      return normalizePath(decodeURI(new URL(url).pathname));
    } catch {
      return null;
    }
  };
  const labels = await labelPaths(
    report.pages.map((row) => pathOf(row.key)).filter((path): path is string => path !== null),
  );
  return {
    ...report,
    pages: report.pages.map((row) => {
      const path = pathOf(row.key);
      const page = path ? labels.get(path) : undefined;
      return page ? { ...row, page } : row;
    }),
  };
}

export const getSearchReport = createServerFn({ method: "GET" })
  .validator(input)
  .handler(async ({ data }): Promise<ReportResult<SearchReport>> => {
    if (!(await authorized())) return { state: "forbidden" };
    const settings = searchConsoleSettings(process.env);
    if ("missing" in settings) return { state: "unconfigured", missing: settings.missing };
    try {
      // Search Console updates a few times a day; a longer reuse spares its quota.
      const key = `gsc:${settings.siteUrl}:${data.days}`;
      return {
        state: "ready",
        report: await cached(key, 3 * ttl, async () =>
          withPageLabels(await searchReport(settings, data.days)),
        ),
      };
    } catch (error) {
      console.error("Website analytics: Search Console report unavailable:", reason(error));
      return { state: "unavailable" };
    }
  });

/** One detailed traffic view, as the page's sub-tab names it. */
export type TrafficInsight =
  | { view: "pages"; report: PagesReport }
  | { view: "audience"; report: AudienceReport }
  | { view: "events"; report: EventsReport }
  | { view: "vitals"; report: VitalsReport };

/** Runs an Umami read behind the editor check, cached for `ttl`, failures logged by name. */
async function umamiRead<T>(
  key: string,
  ttl: number,
  load: (settings: UmamiSettings) => Promise<T>,
  isEmpty?: (report: T) => boolean,
): Promise<ReportResult<T>> {
  if (!(await authorized())) return { state: "forbidden" };
  const settings = umamiSettings(process.env);
  if ("missing" in settings) return { state: "unconfigured", missing: settings.missing };
  try {
    const cacheKey = `umami:${settings.url}:${settings.websiteId}:${key}`;
    return {
      state: "ready",
      report: await cached(cacheKey, ttl, () => load(settings), isEmpty),
    };
  } catch (error) {
    console.error(`Website analytics: Umami ${key.split(":")[0]} unavailable:`, reason(error));
    return { state: "unavailable" };
  }
}

const insightInput = z.object({ days, view: z.enum(trafficViews) });

export const getTrafficInsight = createServerFn({ method: "GET" })
  .validator(insightInput)
  .handler(async ({ data }): Promise<ReportResult<TrafficInsight>> =>
    umamiRead(
      `${data.view}:${data.days}`,
      viewTtl,
      async (settings): Promise<TrafficInsight> => {
        switch (data.view) {
          case "pages":
            return { view: "pages", report: await pagesReport(settings, data.days, labelPaths) };
          case "audience":
            return { view: "audience", report: await audienceReport(settings, data.days) };
          case "events":
            return { view: "events", report: await eventsReport(settings, data.days, labelPaths) };
          case "vitals":
            return { view: "vitals", report: await vitalsReport(settings, data.days, labelPaths) };
        }
      },
      emptyInsight,
    ),
  );

/** A view with nothing in it yet is re-read within seconds, not after the full reuse time. */
function emptyInsight(insight: TrafficInsight) {
  switch (insight.view) {
    case "pages":
      return insight.report.pages.length === 0;
    case "audience":
      return insight.report.devices.length === 0;
    case "events":
      return insight.report.totals.length === 0;
    case "vitals":
      return insight.report.summary.count === 0;
  }
}

/** A public path: starts with one slash, no query, bounded length. */
const pagePath = z
  .string()
  .max(300)
  .regex(/^\/(?!\/)[^?#\s]*$/)
  .transform(normalizePath);

export const getPageDetail = createServerFn({ method: "GET" })
  .validator(z.object({ days, path: pagePath }))
  .handler(async ({ data }): Promise<ReportResult<PageDetailReport>> =>
    umamiRead(
      `page:${data.days}:${data.path}`,
      viewTtl,
      (settings) => pageDetailReport(settings, data.days, data.path, labelPaths),
      (report) => report.stats.pageviews === 0,
    ),
  );

export const getRealtime = createServerFn({ method: "GET" }).handler(
  async (): Promise<ReportResult<RealtimeReport>> =>
    // Polled every 30 seconds by each open page; one Umami read serves them all.
    umamiRead("realtime", 20_000, (settings) => realtimeReport(settings, labelPaths)),
);
