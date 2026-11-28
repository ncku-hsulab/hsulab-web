/**
 * Shapes and pure transforms of the detailed traffic views (pages, paths, audience, events,
 * Web Vitals, one page, realtime), shared by the Umami loaders and the analytics page.
 */
import type { PageRef } from "./page-ref";
import type { RangeDays, Ranked, TrafficStats } from "./report";

export const trafficViews = ["pages", "audience", "events", "vitals"] as const;
export type TrafficView = (typeof trafficViews)[number];

export type PageRow = {
  page: PageRef;
  views: number;
  visitors: number;
  visits: number;
  /** Of visits that include this page; null where only the top pages were measured. */
  bounceRate: number | null;
  /** Mean duration (seconds) of visits that include this page. */
  averageVisit: number | null;
  entries: number;
  exits: number;
};

export type RankedPage = { page: PageRef; value: number };

export type Journey = { steps: PageRef[]; count: number };

/** 頁面: every page with its entries and exits, and the common journeys between them. */
export type PagesReport = { days: RangeDays; pages: PageRow[]; journeys: Journey[] };

export type AudienceReport = {
  days: RangeDays;
  countries: Ranked[];
  cities: Ranked[];
  languages: Ranked[];
  devices: Ranked[];
  browsers: Ranked[];
  os: Ranked[];
  screens: Ranked[];
  referrers: Ranked[];
  channels: Ranked[];
  utmSources: Ranked[];
  utmMediums: Ranked[];
  utmCampaigns: Ranked[];
};

export type ReadFunnel = {
  /** Views of article and publication pages in the range. */
  views: number;
  steps: { depth: 25 | 50 | 75 | 100; count: number }[];
};

export type EventsReport = {
  days: RangeDays;
  /** Every custom event name and its count. */
  totals: Ranked[];
  /** Daily counts per event name, every day of the range. */
  series: { name: string; days: { day: string; value: number }[] }[];
  /** Items whose reading started (25 %) and finished (100 %), most started first. */
  reading: { page: PageRef; started: number; finished: number }[];
  outbound: Ranked[];
  outboundSources: RankedPage[];
  downloads: Ranked[];
  opens: RankedPage[];
  openTypes: Ranked[];
  shares: Ranked[];
  searches: Ranked[];
  contacts: Ranked[];
  languages: Ranked[];
  bookings: RankedPage[];
  read: ReadFunnel;
};

export const vitalNames = ["lcp", "inp", "cls", "fcp", "ttfb"] as const;
export type VitalName = (typeof vitalNames)[number];
export type VitalRating = "good" | "needs-improvement" | "poor";
export type Percentiles = { p50: number; p75: number; p95: number };

/** Google's Core Web Vitals thresholds (good ≤ first, poor > second); CLS has no unit. */
export const vitalThresholds: Record<VitalName, [number, number]> = {
  lcp: [2500, 4000],
  inp: [200, 500],
  cls: [0.1, 0.25],
  fcp: [1800, 3000],
  ttfb: [800, 1800],
};

export function vitalRating(name: VitalName, value: number): VitalRating {
  const [good, poor] = vitalThresholds[name];
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";
}

export type VitalsSummary = { count: number } & Record<VitalName, Percentiles>;

export type VitalsReport = {
  days: RangeDays;
  summary: VitalsSummary;
  /** Pages with the slowest p75, per core metric. */
  pages: Record<"lcp" | "inp" | "cls", ({ page: PageRef; count: number } & Percentiles)[]>;
  devices: ({ label: string; count: number } & Percentiles)[];
};

export type PageDetailReport = {
  days: RangeDays;
  page: PageRef;
  stats: TrafficStats;
  daily: { day: string; pageviews: number; visitors: number }[];
  entries: number;
  exits: number;
  referrers: Ranked[];
  /** Only for article and publication pages: depth reached on this page itself. */
  read: ReadFunnel | null;
  /** Reads of this item anywhere (its page or its dialog): started (25 %) and finished. */
  reading: { started: number; finished: number } | null;
  vitals: VitalsSummary;
};

export type RealtimeReport = {
  visitors: number;
  /** Pages viewed in the last half hour. */
  pages: RankedPage[];
  countries: Ranked[];
  at: number;
};

/**
 * Umami's journeys end with null padding and may list one path at several lengths; keep the
 * multi-page ones, trim the padding and add up repeats.
 */
export function normalizeJourneys(
  rows: { items: (string | null)[]; count: number }[],
  limit = 15,
): { steps: string[]; count: number }[] {
  const merged = new Map<string, { steps: string[]; count: number }>();
  for (const row of rows) {
    const steps = row.items.filter((item): item is string => typeof item === "string" && !!item);
    if (steps.length < 2) continue;
    const key = steps.join("\n");
    const entry = merged.get(key) ?? { steps, count: 0 };
    entry.count += row.count;
    merged.set(key, entry);
  }
  return [...merged.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

/** Depth counts in order, zero where nobody got that far. */
export function readFunnel(views: number, rows: { value: string; total: number }[]): ReadFunnel {
  const depths = [25, 50, 75, 100] as const;
  return {
    views,
    steps: depths.map((depth) => ({
      depth,
      count: rows
        .filter((row) => Number(row.value) === depth)
        .reduce((sum, row) => sum + row.total, 0),
    })),
  };
}
