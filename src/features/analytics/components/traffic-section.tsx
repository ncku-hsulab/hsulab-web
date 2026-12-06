import { useRouterState } from "@tanstack/react-router";
import type { TrafficReport } from "@/features/analytics/lib/report";
import type { PageDetailReport, TrafficView } from "@/features/analytics/lib/insights";
import type { ReportResult, TrafficInsight } from "@/features/analytics/server/analytics.functions";
import { glossary } from "@/features/analytics/lib/glossary";
import { useDelayedPending } from "@ncku-hsulab/ui/loading";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";
import { cn } from "@/lib/utils";
import { formatCount, formatDuration, formatPercent, MetricRow } from "./report-parts";
import { TrendChart } from "./trend-chart";
import { RealtimeVisitors } from "./realtime";
import { PagesView } from "./pages-view";
import { AudienceView } from "./audience-view";
import { EventsView } from "./events-view";
import { VitalsView } from "./vitals-view";
import { PageDetailView } from "./page-detail";
import { TrafficNotice, TrafficPrivacyNote } from "./traffic-notice";

const viewOptions: { value: TrafficView; label: string }[] = [
  { value: "pages", label: "頁面" },
  { value: "audience", label: "訪客" },
  { value: "events", label: "互動" },
  { value: "vitals", label: "速度" },
];

export type TrafficDetail =
  | { kind: "view"; result: ReportResult<TrafficInsight> }
  | { kind: "page"; result: ReportResult<PageDetailReport> };

/**
 * The 流量 tab: the range's supporting numbers and daily chart stay mounted while the
 * views below change, so only the view animates in; then one detailed view, or one page a
 * level below them (a stage: the page slides in, 所有頁面 slides back).
 */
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
  // While the next view loads, the current one stays put and, past 300 ms, quietly dims.
  const loading = useDelayedPending(useRouterState({ select: (state) => state.isLoading }));
  if (result.state !== "ready")
    return (
      <section aria-label="流量">
        <TrafficNotice result={result} />
      </section>
    );
  return (
    <section aria-label="流量">
      <ViewTransition
        viewKey={detail.kind === "page" ? "page" : "views"}
        depth={detail.kind === "page" ? 1 : 0}
      >
        {detail.kind === "page" ? (
          <PageDetailView result={detail.result} onBack={() => onPage(null)} />
        ) : (
          <>
            <TrafficOverview report={result.report} />
            <Segmented
              label="流量明細"
              className="mt-12 mb-8"
              value={view}
              options={viewOptions}
              onChange={onView}
            />
            <div
              className={cn("transition-opacity duration-200", loading && "opacity-60")}
              aria-busy={loading}
            >
              {/* Every view is a sibling: one rises in place of another. */}
              <ViewTransition viewKey={view} depth={0}>
                <InsightView result={detail.result} onPage={onPage} />
              </ViewTransition>
            </div>
            <TrafficPrivacyNote />
          </>
        )}
      </ViewTransition>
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
            value: stats.visits,
            format: formatCount,
            explain: glossary.visits,
            compare: { current: stats.visits, previous: previous.visits },
          },
          {
            label: "跳出率",
            value: stats.bounceRate,
            format: formatPercent,
            explain: glossary.bounce,
            compare: {
              current: stats.bounceRate,
              previous: previous.bounceRate,
              lowerIsBetter: true,
            },
          },
          {
            label: "平均停留",
            value: stats.averageVisit,
            format: formatDuration,
            explain: glossary.time,
            compare: { current: stats.averageVisit, previous: previous.averageVisit },
          },
        ]}
      >
        <RealtimeVisitors />
      </MetricRow>
      {/* Keyed by range: a new range draws in, a sub-tab change does not. */}
      <TrendChart
        key={report.days}
        label={`近 ${report.days} 天每日瀏覽與訪客`}
        points={report.daily.map((day) => ({
          day: day.day,
          value: day.pageviews,
          secondary: day.visitors,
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
    case "audience":
      return <AudienceView report={insight.report} />;
    case "events":
      return <EventsView report={insight.report} onPage={onPage} />;
    case "vitals":
      return <VitalsView report={insight.report} onPage={onPage} />;
  }
}
