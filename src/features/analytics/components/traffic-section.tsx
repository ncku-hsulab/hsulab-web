import { useState } from "react";
import type { TrafficReport } from "@/features/analytics/lib/report";
import type { ReportResult } from "@/features/analytics/server/analytics.functions";
import { Segmented } from "@/features/workspace/components/segmented";
import {
  Code,
  formatCount,
  formatDuration,
  formatPercent,
  MetricRow,
  RankedList,
  SectionNotice,
  SourceNote,
} from "./report-parts";
import { TrendChart } from "./trend-chart";

const devices: Record<string, string> = {
  desktop: "桌上型電腦",
  laptop: "筆記型電腦",
  mobile: "手機",
  tablet: "平板",
};

const browsers: Record<string, string> = {
  chrome: "Chrome",
  crios: "Chrome（iOS）",
  safari: "Safari",
  ios: "Safari（iOS）",
  "ios-webview": "iOS 內嵌瀏覽器",
  "edge-chromium": "Edge",
  edge: "Edge",
  firefox: "Firefox",
  fxios: "Firefox（iOS）",
  opera: "Opera",
  samsung: "Samsung Internet",
  facebook: "Facebook 內建瀏覽器",
  instagram: "Instagram 內建瀏覽器",
  line: "LINE 內建瀏覽器",
};

function countryName(code: string) {
  if (!code) return "未知";
  try {
    return new Intl.DisplayNames(["zh-TW"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export const trafficSource = "Umami（不使用 cookie）";

/** The 流量 tab: Umami's supporting numbers, daily views and the top dimensions. */
export function TrafficSection({ result }: { result: ReportResult<TrafficReport> }) {
  return (
    <section aria-label="流量">
      {result.state === "ready" ? (
        <TrafficReportView report={result.report} />
      ) : result.state === "unconfigured" ? (
        <SectionNotice
          title="尚未連接 Umami"
          summary="網站還沒有連上流量統計服務。"
          setup={
            <>
              <p>
                Umami 服務啟用後，在網站執行環境設定 <Code>UMAMI_API_URL</Code>、
                <Code>UMAMI_API_USERNAME</Code>、<Code>UMAMI_API_PASSWORD</Code> 與{" "}
                <Code>UMAMI_WEBSITE_ID</Code>，再重新啟動網站。缺少：
                {result.missing.map((name, index) => (
                  <span key={name}>
                    {index ? "、" : ""}
                    <Code>{name}</Code>
                  </span>
                ))}
                。
              </p>
              <p>
                公開頁面的追蹤另需 <Code>UMAMI_SCRIPT_URL</Code>。步驟見網站 repo 的{" "}
                <Code>docs/ANALYTICS.md</Code>。
              </p>
            </>
          }
        />
      ) : result.state === "unavailable" ? (
        <SectionNotice
          title="暫時讀不到 Umami 資料"
          summary={
            <>公開網站不受影響。請確認 Umami 服務正常運作，且唯讀帳號仍能登入；稍後重新整理即可。</>
          }
        />
      ) : (
        <SectionNotice title="需要網站管理權限" summary={<>請以網站管理員帳號登入後再查看。</>} />
      )}
    </section>
  );
}

type TrafficView = "content" | "audience";
const trafficViews: { value: TrafficView; label: string }[] = [
  { value: "content", label: "頁面與來源" },
  { value: "audience", label: "地區與裝置" },
];

function TrafficReportView({ report }: { report: TrafficReport }) {
  const { stats, previous } = report;
  const [view, setView] = useState<TrafficView>("content");
  return (
    <>
      <MetricRow
        metrics={[
          {
            label: "造訪次數",
            value: formatCount(stats.visits),
            compare: { current: stats.visits, previous: previous.visits },
          },
          {
            label: "跳出率",
            value: formatPercent(stats.bounceRate),
            compare: {
              current: stats.bounceRate,
              previous: previous.bounceRate,
              lowerIsBetter: true,
            },
          },
          {
            label: "平均停留",
            value: formatDuration(stats.averageVisit),
            compare: { current: stats.averageVisit, previous: previous.averageVisit },
          },
        ]}
      />
      <TrendChart
        label={`近 ${report.days} 天每日瀏覽次數長條圖`}
        unit="次"
        points={report.daily.map((day) => ({
          day: day.day,
          value: day.pageviews,
          detail: `${day.visitors.toLocaleString("zh-TW")} 位訪客`,
        }))}
      />
      <Segmented
        label="流量明細"
        variant="plain"
        className="mt-10 mb-5"
        value={view}
        options={trafficViews}
        onChange={setView}
      />
      {view === "content" ? (
        <div className="grid gap-x-12 gap-y-9 md:grid-cols-2">
          <RankedList
            title="熱門頁面"
            rows={report.pages.map((row) => ({
              key: row.label,
              label: row.label || "/",
              title: row.label || "/",
              value: row.value,
            }))}
          />
          <RankedList
            title="來源網站"
            rows={report.referrers.map((row) => ({
              key: row.label,
              label: row.label || "直接造訪",
              title: row.label || undefined,
              value: row.value,
            }))}
          />
        </div>
      ) : (
        <div className="grid gap-x-12 gap-y-9 md:grid-cols-2 xl:grid-cols-3">
          <RankedList
            title="國家／地區"
            rows={report.countries.map((row) => ({
              key: row.label,
              // Region names come from each runtime's ICU data, which may word them differently.
              label: <span suppressHydrationWarning>{countryName(row.label)}</span>,
              value: row.value,
            }))}
          />
          <RankedList
            title="裝置"
            rows={report.devices.map((row) => ({
              key: row.label,
              label: devices[row.label] ?? (row.label || "未知"),
              value: row.value,
            }))}
          />
          <RankedList
            title="瀏覽器"
            rows={report.browsers.map((row) => ({
              key: row.label,
              label: browsers[row.label] ?? (row.label || "未知"),
              value: row.value,
            }))}
          />
        </div>
      )}
      <SourceNote source={trafficSource}>
        Umami 不使用 cookie，也不保存完整 IP；開啟「不要追蹤」的瀏覽器與網站管理工作區不列入統計。
      </SourceNote>
    </>
  );
}
