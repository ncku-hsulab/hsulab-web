import { ArrowLeft, ExternalLink } from "lucide-react";
import type { PageDetailReport } from "@/features/analytics/lib/insights";
import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { Button } from "@/components/ui/button";
import { glossary } from "@/features/analytics/lib/glossary";
import { formatCount, formatDuration, formatPercent, MetricRow, ViewGroup } from "./report-parts";
import { RankedBars } from "./charts/ranked-bars";
import { HostBadge } from "./charts/small-charts";
import { CountUp } from "./charts/count-up";
import { TrendChart } from "./trend-chart";
import { LangTag } from "./page-label";
import { ReadFunnelChart } from "./read-funnel";
import { VitalTiles } from "./vitals-view";
import { TrafficNotice, TrafficPrivacyNote } from "./traffic-notice";

/** One page's own report: its trend, how visits reach and leave it, reading and speed. */
export function PageDetailView({
  result,
  onBack,
}: {
  result: ReportResult<PageDetailReport>;
  onBack: () => void;
}) {
  return (
    <div>
      <Button variant="ghost" size="sm" className="-ml-2 mb-4 rounded-full" onClick={onBack}>
        <ArrowLeft className="size-4" aria-hidden />
        所有頁面
      </Button>
      {result.state === "ready" ? (
        <Detail report={result.report} />
      ) : (
        <TrafficNotice result={result} />
      )}
    </div>
  );
}

function Detail({ report }: { report: PageDetailReport }) {
  const { page, stats } = report;
  return (
    <>
      <header className="mb-8 min-w-0">
        {page.kind && <p className="mb-1 text-[13px] text-muted-foreground">{page.kind}</p>}
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
          <span className="min-w-0 [overflow-wrap:anywhere]">{page.label ?? page.path}</span>
          <LangTag lang={page.lang} />
        </h2>
        <a
          href={page.path}
          target="_blank"
          rel="noopener"
          className="mt-1 inline-flex max-w-full items-center gap-1 font-mono text-[12.5px] text-muted-foreground hover:text-foreground"
        >
          <span className="truncate">{page.path}</span>
          <ExternalLink className="size-3 shrink-0" aria-hidden />
          <span className="sr-only">（在新分頁開啟）</span>
        </a>
      </header>
      <MetricRow
        metrics={[
          { label: "瀏覽", value: stats.pageviews, format: formatCount, explain: glossary.views },
          { label: "訪客", value: stats.visitors, format: formatCount, explain: glossary.visitors },
          {
            label: "停留",
            value: stats.averageVisit,
            format: formatDuration,
            explain: glossary.time,
          },
          {
            label: "跳出率",
            value: stats.bounceRate,
            format: formatPercent,
            explain: glossary.bounce,
          },
          { label: "入口", value: report.entries, format: formatCount, explain: glossary.entries },
          { label: "離開", value: report.exits, format: formatCount, explain: glossary.exits },
        ]}
      />
      <TrendChart
        label={`近 ${report.days} 天這頁每日瀏覽與訪客`}
        points={report.daily.map((day) => ({
          day: day.day,
          value: day.pageviews,
          secondary: day.visitors,
        }))}
      />
      <div className="mt-14 grid grid-cols-1 gap-y-14">
        <ViewGroup title="閱讀與來源">
          {report.reading && (
            <section className="min-w-0">
              <h3 className="mb-3 text-[13px] font-medium text-muted-foreground">讀完的比例</h3>
              <p className="text-3xl font-semibold tracking-tight">
                <CountUp
                  value={
                    report.reading.started ? report.reading.finished / report.reading.started : 0
                  }
                  format={formatPercent}
                />
              </p>
              <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                {report.reading.started} 次開始閱讀（含對話框）· {report.reading.finished} 次讀完
              </p>
            </section>
          )}
          {report.read && report.read.steps[0]!.count > 0 && (
            <ReadFunnelChart funnel={report.read} title="在這頁讀到哪裡" />
          )}
          <RankedBars
            title="從哪裡來"
            unit="位訪客"
            empty="這段期間沒有從其他網站連到這頁。"
            rows={report.referrers.map((row) => ({
              key: row.label,
              text: row.label || "直接造訪",
              label: row.label || "直接造訪",
              lead: <HostBadge host={row.label} />,
              value: row.value,
            }))}
          />
        </ViewGroup>
        <ViewGroup title="載入速度" columns={1}>
          <VitalTiles summary={report.vitals} />
        </ViewGroup>
      </div>
      <TrafficPrivacyNote />
    </>
  );
}
