import { ArrowLeft, ExternalLink } from "lucide-react";
import type { PageDetailReport } from "@/features/analytics/lib/insights";
import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { Button } from "@/components/ui/button";
import {
  formatCount,
  formatDuration,
  formatPercent,
  MetricRow,
  RankedList,
  ViewGroup,
} from "./report-parts";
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
      <header className="mb-7 min-w-0">
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">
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
          { label: "瀏覽", value: formatCount(stats.pageviews) },
          { label: "訪客", value: formatCount(stats.visitors) },
          {
            label: "平均停留",
            value: formatDuration(stats.averageVisit),
            info: "包含這頁的造訪平均多長；Umami 不分開記錄每一頁的停留時間。",
          },
          {
            label: "跳出率",
            value: formatPercent(stats.bounceRate),
            info: "包含這頁的造訪中，只看這一頁就離開的比例。",
          },
          { label: "入口", value: formatCount(report.entries), info: "從這頁進站的造訪。" },
          { label: "離開", value: formatCount(report.exits), info: "在這頁結束的造訪。" },
        ]}
      />
      <TrendChart
        label={`近 ${report.days} 天這頁每日瀏覽次數長條圖`}
        unit="次"
        points={report.daily.map((day) => ({
          day: day.day,
          value: day.pageviews,
          detail: `${day.visitors.toLocaleString("zh-TW")} 位訪客`,
        }))}
      />
      <div className="mt-12 grid grid-cols-1 gap-y-12">
        <ViewGroup title="閱讀與來源">
          {report.read && <ReadFunnelChart funnel={report.read} />}
          <RankedList
            title="來源網站"
            rows={report.referrers.map((row) => ({
              key: row.label,
              label: row.label || "直接造訪",
              title: row.label || undefined,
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
