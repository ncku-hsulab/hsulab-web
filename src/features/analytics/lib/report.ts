/** Report ranges, shapes and pure transforms shared by the analytics server and page. */
import type { PageRef } from "./page-ref";

export const rangeOptions = [7, 30, 90] as const;
export type RangeDays = (typeof rangeOptions)[number];

export const isRangeDays = (value: unknown): value is RangeDays =>
  rangeOptions.includes(value as RangeDays);

const taipeiOffset = 8 * 3600_000; // Asia/Taipei has no daylight saving time.
const dayMs = 86400_000;

export type ReportWindow = {
  /** Inclusive start (Taipei midnight) and the current time, in epoch milliseconds. */
  startAt: number;
  endAt: number;
  /** Taipei calendar days, oldest first; the last one is today. */
  days: string[];
};

/** The last `count` Taipei calendar days, today included. */
export function reportWindow(count: RangeDays, now = Date.now()): ReportWindow {
  const todayStart = Math.floor((now + taipeiOffset) / dayMs) * dayMs - taipeiOffset;
  const startAt = todayStart - (count - 1) * dayMs;
  const days = Array.from({ length: count }, (_, index) =>
    new Date(startAt + taipeiOffset + index * dayMs).toISOString().slice(0, 10),
  );
  return { startAt, endAt: now, days };
}

/** Puts values on every day of the window, zero where the source has no row; sums repeats. */
export function fillDays<K extends string>(
  days: string[],
  rows: { day: string; values: Partial<Record<K, number>> }[],
  keys: readonly K[],
): ({ day: string } & Record<K, number>)[] {
  const byDay = new Map<string, Record<string, number>>();
  for (const row of rows) {
    const day = row.day.slice(0, 10);
    const totals = byDay.get(day) ?? {};
    for (const key of keys) totals[key] = (totals[key] ?? 0) + (row.values[key] ?? 0);
    byDay.set(day, totals);
  }
  return days.map((day) => {
    const totals = byDay.get(day) ?? {};
    const filled = Object.fromEntries(keys.map((key) => [key, totals[key] ?? 0])) as Record<
      K,
      number
    >;
    return { day, ...filled };
  });
}

export type Ranked = { label: string; value: number };

export type TrafficStats = {
  pageviews: number;
  visitors: number;
  visits: number;
  /** Share of visits with a single view, 0–1. */
  bounceRate: number;
  /** Mean visit duration in seconds. */
  averageVisit: number;
};

export type TrafficReport = {
  days: RangeDays;
  stats: TrafficStats;
  previous: TrafficStats;
  daily: { day: string; pageviews: number; visitors: number }[];
};

/** Umami's totals → rates and averages; a visit-less period reads as zero, not NaN. */
export function trafficStats(raw: {
  pageviews: number;
  visitors: number;
  visits: number;
  bounces: number;
  totaltime: number;
}): TrafficStats {
  const visits = Math.max(0, raw.visits);
  return {
    pageviews: raw.pageviews,
    visitors: raw.visitors,
    visits,
    bounceRate: visits ? Math.min(1, raw.bounces / visits) : 0,
    averageVisit: visits ? raw.totaltime / visits : 0,
  };
}

export type SearchRow = {
  key: string;
  /** For the pages list: what the page is (the key is its full URL). */
  page?: PageRef;
  clicks: number;
  impressions: number;
  /** 0–1 */
  ctr: number;
  position: number;
};

export type SearchReport = {
  days: RangeDays;
  totals: Omit<SearchRow, "key">;
  daily: { day: string; clicks: number; impressions: number }[];
  queries: SearchRow[];
  pages: SearchRow[];
  sitemaps: {
    path: string;
    lastDownloaded: string | null;
    isPending: boolean;
    errors: number;
    warnings: number;
    submitted: number;
  }[];
};

/** Relative change against the previous period, or null when there is nothing to compare. */
export function change(current: number, previous: number): number | null {
  if (!previous) return null;
  return (current - previous) / previous;
}

/** The analytics page's tabs: Umami traffic, Search Console search. */
export const analyticsTabs = ["traffic", "search"] as const;
export type AnalyticsTab = (typeof analyticsTabs)[number];
