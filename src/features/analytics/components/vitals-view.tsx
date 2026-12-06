import { useState } from "react";
import type { VitalsReport, VitalsSummary } from "@/features/analytics/lib/insights";
import { glossary } from "@/features/analytics/lib/glossary";
import { status } from "@/features/analytics/lib/chart-colors";
import { deviceName } from "@/features/analytics/lib/dimension-labels";
import { InfoTip } from "@ncku-hsulab/ui/info-tip";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { PageLabel, pageText } from "./page-label";
import { ViewGroup } from "./report-parts";
import { Term } from "./charts/hint";
import {
  formatVital,
  measured,
  RatingBadge,
  ratingText,
  VitalGauge,
  VitalTrack,
} from "./charts/vital-charts";

const core = [
  { name: "lcp", short: "LCP", title: "主要內容出現" },
  { name: "inp", short: "INP", title: "點擊後的反應" },
  { name: "cls", short: "CLS", title: "版面穩不穩" },
] as const;

function SpeedExplainer() {
  return (
    <InfoTip label="速度怎麼看">
      <p>
        這些數字來自真實訪客的瀏覽器，每次瀏覽回報一次。每個指標取 p75：四分之三的瀏覽比它快，這也是
        Google 評分的方式。
      </p>
      <p className="mt-2">
        綠色是良好、琥珀色需要改善、紅色不佳，門檻是 Google
        的建議值。指針指在哪一區，就是這段期間大多數訪客的體驗。
      </p>
    </InfoTip>
  );
}

/** p75 gauges for the three core vitals, with FCP and TTFB as quieter numbers. */
export function VitalTiles({ summary }: { summary: VitalsSummary }) {
  if (!summary.count)
    return (
      <p className="max-w-md text-sm text-pretty text-muted-foreground">
        這段期間還沒有速度資料。公開頁面每次瀏覽會在訪客離開或 10 秒後回報一次載入與互動速度。
      </p>
    );
  return (
    <div className="grid grid-cols-1 gap-8">
      <div className="grid grid-cols-3 gap-x-3 gap-y-10 sm:gap-x-8">
        {core.map((metric) => {
          const value = summary[metric.name];
          const ok = measured(metric.name, value);
          return (
            <div key={metric.name} className="grid min-w-0 justify-items-center text-center">
              <span className="text-[11.5px] text-balance text-muted-foreground sm:text-[12.5px]">
                <span className="max-sm:hidden">{metric.title} </span>
                <Term label={metric.short} explain={glossary[metric.name]} />
              </span>
              {ok ? (
                <>
                  <VitalGauge name={metric.name} value={value} />
                  <span className="mt-1 text-lg font-semibold tracking-tight tabular-nums sm:text-2xl">
                    {formatVital(metric.name, value.p75)}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center justify-center gap-x-2">
                    <RatingBadge name={metric.name} value={value.p75} />
                    <Term
                      className="text-[11px] text-muted-foreground"
                      label="p75"
                      explain={`${glossary.p75} 中位數 ${formatVital(metric.name, value.p50)}；最慢 5% 約 ${formatVital(metric.name, value.p95)}。`}
                    />
                  </span>
                </>
              ) : (
                <p className="mt-6 max-w-48 text-sm text-pretty text-muted-foreground">
                  尚無量測：訪客還沒有在頁面上點擊或輸入。
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[13px] text-muted-foreground tabular-nums">
        <span>
          <Term label="量測" explain={glossary.measurements} />{" "}
          {summary.count.toLocaleString("zh-TW")} 次
        </span>
        <span>
          <Term label="FCP" explain={glossary.fcp} /> {formatVital("fcp", summary.fcp.p75)}
        </span>
        <span>
          <Term label="TTFB" explain={glossary.ttfb} /> {formatVital("ttfb", summary.ttfb.p75)}
        </span>
      </p>
    </div>
  );
}

const metricOptions = core.map((metric) => ({ value: metric.name, label: metric.short }));

/** 速度: Core Web Vitals from real visitors, the slowest pages and devices side by side. */
export function VitalsView({
  report,
  onPage,
}: {
  report: VitalsReport;
  onPage: (path: string) => void;
}) {
  const [metric, setMetric] = useState<"lcp" | "inp" | "cls">("lcp");
  const pages = report.pages[metric].filter((row) => measured(metric, row));
  return (
    <div className="grid grid-cols-1 gap-y-14">
      <section aria-label="整體速度" className="min-w-0">
        <h3 className="mb-6 text-sm font-semibold">
          整體速度（p75）
          <SpeedExplainer />
        </h3>
        <VitalTiles summary={report.summary} />
      </section>
      {report.summary.count > 0 && (
        <ViewGroup title="哪裡慢" columns={1}>
          <div className="grid min-w-0 gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Legend />
              <Segmented label="指標" value={metric} options={metricOptions} onChange={setMetric} />
            </div>
            <div className="grid min-w-0 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <section className="min-w-0">
                <h4 className="mb-3 text-[13px] font-medium text-muted-foreground">最慢的頁面</h4>
                {pages.length ? (
                  <ul className="grid grid-cols-1 gap-1">
                    {pages.map((row) => (
                      <li
                        key={row.page.path}
                        className="grid min-w-0 grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_10rem_5.5rem]"
                      >
                        <button
                          type="button"
                          onClick={() => onPage(row.page.path)}
                          aria-label={`${pageText(row.page)}，查看這頁的報表`}
                          className="min-w-0 rounded-lg py-1.5 text-left text-sm hover:text-primary focus-visible:outline-none focus-visible:underline focus-visible:decoration-current focus-visible:decoration-solid focus-visible:decoration-2 focus-visible:underline-offset-4"
                        >
                          <PageLabel page={row.page} layout="stack" />
                        </button>
                        <div className="max-sm:col-span-2 max-sm:row-start-2">
                          <VitalTrack name={metric} value={row} label={pageText(row.page)} />
                        </div>
                        <span className="text-right text-sm tabular-nums max-sm:col-start-2 max-sm:row-start-1">
                          <span className="block font-medium">{formatVital(metric, row.p75)}</span>
                          <span className="text-[11px] text-muted-foreground">
                            {row.count} 次量測
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">這段期間沒有這個指標的頁面資料。</p>
                )}
              </section>
              <section className="min-w-0">
                <h4 className="mb-3 text-[13px] font-medium text-muted-foreground">各裝置的 LCP</h4>
                <ul className="grid grid-cols-1 gap-4">
                  {report.devices.map((row) => (
                    <li key={row.label} className="grid min-w-0 gap-1.5">
                      <span className="flex items-baseline justify-between gap-3 text-sm">
                        <span>{deviceName(row.label)}</span>
                        <span className="flex items-center gap-2 tabular-nums">
                          <span className="font-medium">{formatVital("lcp", row.p75)}</span>
                          <RatingBadge name="lcp" value={row.p75} />
                        </span>
                      </span>
                      <VitalTrack name="lcp" value={row} label={deviceName(row.label)} />
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </ViewGroup>
      )}
    </div>
  );
}

/** How to read a track: zones, the p50–p95 band and the p75 dot. */
function Legend() {
  const zones = (["good", "needs-improvement", "poor"] as const).map((rating) => (
    <span key={rating} className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className="h-2 w-3.5 rounded-full"
        style={{
          background: status[rating].fill,
          boxShadow: `inset 0 0 0 1px ${status[rating].ink}33`,
        }}
      />
      {ratingText[rating].label}
    </span>
  ));
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {zones}
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="h-1.5 w-5 rounded-full bg-foreground/20" />
        一半到 95% 的瀏覽
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-full bg-foreground" />
        p75
      </span>
    </p>
  );
}
