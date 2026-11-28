import type { TrafficReport } from "@/features/analytics/lib/report";
import type { TrafficView } from "@/features/analytics/lib/insights";
import type { ReportResult, TrafficInsight } from "@/features/analytics/server/analytics.functions";
import type { PageDetailReport } from "@/features/analytics/lib/insights";
import { Segmented } from "@/features/workspace/components/segmented";
import { formatCount, formatDuration, formatPercent, MetricRow } from "./report-parts";
import { TrafficNotice, TrafficPrivacyNote } from "./traffic-notice";
import { TrendChart } from "./trend-chart";
import { RealtimeVisitors } from "./realtime";
import { PagesView } from "./pages-view";
import { PathsView } from "./paths-view";
import { AudienceView } from "./audience-view";
import { EventsView } from "./events-view";
import { VitalsView } from "./vitals-view";
import { PageDetailView } from "./page-detail";

const viewOptions: { value: TrafficView; label: string }[] = [
  { value: "pages", label: "頁面" },
  { value: "paths", label: "路徑" },
  { value: "audience", label: "訪客" },
  { value: "events", label: "互動" },
  { value: "vitals", label: "速度" },
];

export type TrafficDetail =
  | { kind: "view"; result: ReportResult<TrafficInsight> }
  | { kind: "page"; result: ReportResult<PageDetailReport> };

/** The 流量 tab: Umami's supporting numbers and daily views, then one detailed view. */
export function TrafficSection({
  result,
  detail,
  view,
  onView,
  onPage,
}: {
  result: ReportResult<TrafficReport>;
  detail: TrafficDetail;
  view: TrafficView;
  onView: (view: TrafficView) => void;
  /** Opens one page's detail; null returns to the list. */
  onPage: (path: string | null) => void;
}) {
  return (
    <section aria-label="流量">
      {result.state === "ready" ? (
        detail.kind === "page" ? (
          <PageDetailView result={detail.result} onBack={() => onPage(null)} />
        ) : (
          <>
            <TrafficOverview report={result.report} />
            <Segmented
              label="流量明細"
              variant="plain"
              className="mt-10 mb-6"
              value={view}
              options={viewOptions}
              onChange={onView}
            />
            <InsightView result={detail.result} onPage={onPage} />
            <TrafficPrivacyNote />
          </>
        )
      ) : (
        <TrafficNotice result={result} />
      )}
    </section>
  );
}

function TrafficOverview({ report }: { report: TrafficReport }) {
  const { stats, previous } = report;
  return (
    <>
      <MetricRow
        metrics={[
          {
            label: "造訪次數",
            value: formatCount(stats.visits),
            compare: { current: stats.visits, previous: previous.visits },
            info: "一次造訪是同一位訪客連續的瀏覽；閒置 30 分鐘後再來算新的一次。",
          },
          {
            label: "跳出率",
            value: formatPercent(stats.bounceRate),
            compare: {
              current: stats.bounceRate,
              previous: previous.bounceRate,
              lowerIsBetter: true,
            },
            info: "只看了一頁就離開的造訪所占比例。",
          },
          {
            label: "平均停留",
            value: formatDuration(stats.averageVisit),
            compare: { current: stats.averageVisit, previous: previous.averageVisit },
          },
        ]}
      >
        <RealtimeVisitors />
      </MetricRow>
      <TrendChart
        label={`近 ${report.days} 天每日瀏覽次數長條圖`}
        unit="次"
        points={report.daily.map((day) => ({
          day: day.day,
          value: day.pageviews,
          detail: `${day.visitors.toLocaleString("zh-TW")} 位訪客`,
        }))}
      />
    </>
  );
}

function InsightView({
  result,
  onPage,
}: {
  result: ReportResult<TrafficInsight>;
  onPage: (path: string) => void;
}) {
  if (result.state !== "ready") return <TrafficNotice result={result} />;
  const insight = result.report;
  switch (insight.view) {
    case "pages":
      return <PagesView report={insight.report} onPage={onPage} />;
    case "paths":
      return <PathsView report={insight.report} onPage={onPage} />;
    case "audience":
      return <AudienceView report={insight.report} />;
    case "events":
      return <EventsView report={insight.report} onPage={onPage} />;
    case "vitals":
      return <VitalsView report={insight.report} onPage={onPage} />;
  }
}
