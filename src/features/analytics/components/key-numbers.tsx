import type { RangeDays, SearchReport, TrafficReport } from "@/features/analytics/lib/report";
import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { Delta, formatCount } from "./report-parts";

type Key = {
  label: string;
  value: string | null;
  compare?: { current: number; previous: number };
  /** Why there is no number: the source is not connected or not answering. */
  missing?: string;
};

function missing(result: ReportResult<unknown>, source: string) {
  if (result.state === "unconfigured") return `尚未連接 ${source}`;
  if (result.state === "unavailable") return `暫時讀不到 ${source}`;
  if (result.state === "forbidden") return "需要網站管理權限";
  return undefined;
}

/** The few numbers that matter for the range, from both sources, above the tabs. */
export function KeyNumbers({
  days,
  traffic,
  search,
}: {
  days: RangeDays;
  traffic: ReportResult<TrafficReport>;
  search: ReportResult<SearchReport>;
}) {
  const stats = traffic.state === "ready" ? traffic.report : null;
  const totals = search.state === "ready" ? search.report.totals : null;
  const keys: Key[] = [
    {
      label: "瀏覽次數",
      value: stats && formatCount(stats.stats.pageviews),
      compare: stats
        ? { current: stats.stats.pageviews, previous: stats.previous.pageviews }
        : undefined,
      missing: missing(traffic, "Umami"),
    },
    {
      label: "不重複訪客",
      value: stats && formatCount(stats.stats.visitors),
      compare: stats
        ? { current: stats.stats.visitors, previous: stats.previous.visitors }
        : undefined,
      missing: missing(traffic, "Umami"),
    },
    {
      label: "搜尋點擊",
      value: totals && formatCount(totals.clicks),
      missing: missing(search, "Search Console"),
    },
    {
      label: "搜尋曝光",
      value: totals && formatCount(totals.impressions),
      missing: missing(search, "Search Console"),
    },
  ];
  return (
    <section aria-label={`近 ${days} 天重點數字`}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4">
        {keys.map((key) => (
          <div key={key.label} className="min-w-0">
            <dt className="text-[13px] text-muted-foreground">{key.label}</dt>
            <dd className="mt-1">
              <span className="block text-[28px] leading-tight font-semibold tracking-tight tabular-nums lg:text-[34px]">
                {key.value ?? "—"}
              </span>
              <span className="mt-0.5 block min-h-4 text-xs">
                {key.compare ? (
                  <Delta {...key.compare} />
                ) : key.missing ? (
                  <span className="text-muted-foreground">{key.missing}</span>
                ) : null}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
