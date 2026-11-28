import { useState } from "react";
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import {
  vitalRating,
  vitalThresholds,
  type Percentiles,
  type VitalName,
  type VitalRating,
  type VitalsReport,
  type VitalsSummary,
} from "@/features/analytics/lib/insights";
import { deviceName } from "@/features/analytics/lib/dimension-labels";
import { InfoTip } from "@/features/booking/components/info-tip";
import { Segmented } from "@/features/workspace/components/segmented";
import { cn } from "@/lib/utils";
import { PageLabel } from "./page-label";
import { ViewGroup } from "./report-parts";

/** Status colours, reserved for ratings and always paired with an icon and a word. */
const ratingStyle: Record<VitalRating, { color: string; label: string; Icon: typeof CircleCheck }> =
  {
    good: { color: "#0ca30c", label: "良好", Icon: CircleCheck },
    "needs-improvement": { color: "#d99100", label: "需要改善", Icon: CircleAlert },
    poor: { color: "#d03b3b", label: "不佳", Icon: CircleX },
  };

const vitalInfo: Record<VitalName, { name: string; about: string }> = {
  lcp: { name: "最大內容繪製 LCP", about: "主要內容（大標題、首圖）出現所需的時間。" },
  inp: { name: "互動到下一次繪製 INP", about: "點擊、輸入後畫面回應所需的時間。" },
  cls: { name: "累計版面位移 CLS", about: "載入時內容意外跳動的程度，沒有單位。" },
  fcp: { name: "首次內容繪製 FCP", about: "第一個文字或圖片出現的時間。" },
  ttfb: { name: "第一個位元組 TTFB", about: "伺服器開始回應所需的時間。" },
};

export function formatVital(name: VitalName, value: number) {
  if (name === "cls") return value.toFixed(2);
  if (value >= 1000) return `${(value / 1000).toFixed(1)} 秒`;
  return `${Math.round(value)} 毫秒`;
}

export function RatingBadge({ name, value }: { name: VitalName; value: number }) {
  const rating = ratingStyle[vitalRating(name, value)];
  return (
    <span className="inline-flex items-center gap-1 text-xs text-foreground">
      <rating.Icon className="size-3.5" style={{ color: rating.color }} aria-hidden />
      {rating.label}
    </span>
  );
}

/** Where p75 sits against Google's thresholds: good, needs improvement, poor. */
function ThresholdBar({ name, value }: { name: VitalName; value: number }) {
  const [good, poor] = vitalThresholds[name];
  const end = poor * 1.5;
  const at = (point: number) => `${Math.min(100, (point / end) * 100)}%`;
  return (
    <div className="relative mt-3 h-1.5" aria-hidden>
      <div className="flex h-full gap-[2px] overflow-hidden rounded-full">
        <span style={{ width: at(good), background: "#0ca30c55" }} />
        <span style={{ width: `calc(${at(poor)} - ${at(good)})`, background: "#fab21966" }} />
        <span className="flex-1" style={{ background: "#d03b3b44" }} />
      </div>
      <span
        className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-background"
        style={{ left: at(value) }}
      />
    </div>
  );
}

function VitalTile({ name, value }: { name: VitalName; value: Percentiles }) {
  const info = vitalInfo[name];
  const [good, poor] = vitalThresholds[name];
  return (
    <div className="min-w-0">
      <dt className="flex h-6 items-center gap-0.5 text-[12.5px] text-muted-foreground">
        {info.name}
        <InfoTip label={info.name} className="size-6">
          <p>{info.about}</p>
          <p className="mt-2">
            這裡是真實訪客的第 75 百分位數（四分之三的瀏覽比它快）。Google 標準：
            {formatVital(name, good)} 以內良好，超過 {formatVital(name, poor)} 不佳。
          </p>
          <p className="mt-2 text-muted-foreground">
            中位數 {formatVital(name, value.p50)}；最慢 5% 約 {formatVital(name, value.p95)}。
          </p>
        </InfoTip>
      </dt>
      <dd className="mt-0.5">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-2xl font-semibold tracking-tight tabular-nums">
            {formatVital(name, value.p75)}
          </span>
          <RatingBadge name={name} value={value.p75} />
        </span>
        <ThresholdBar name={name} value={value.p75} />
      </dd>
    </div>
  );
}

/** p75 tiles for the core vitals, with FCP and TTFB as quieter supporting numbers. */
export function VitalTiles({ summary }: { summary: VitalsSummary }) {
  if (!summary.count)
    return (
      <p className="text-sm text-muted-foreground">
        這段期間還沒有速度資料。公開頁面每次瀏覽會在離開或 10 秒後回報一次。
      </p>
    );
  return (
    <div>
      <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-3">
        {(["lcp", "inp", "cls"] as const).map((name) => (
          <VitalTile key={name} name={name} value={summary[name]} />
        ))}
      </dl>
      <p className="mt-6 text-[13px] text-muted-foreground tabular-nums">
        {summary.count.toLocaleString("zh-TW")} 次量測 · FCP {formatVital("fcp", summary.fcp.p75)} ·
        TTFB {formatVital("ttfb", summary.ttfb.p75)}（皆為 p75）
      </p>
    </div>
  );
}

const pageMetrics = [
  { value: "lcp", label: "LCP" },
  { value: "inp", label: "INP" },
  { value: "cls", label: "CLS" },
] as const;

/** 速度: Core Web Vitals from real visitors, the slowest pages and by device. */
export function VitalsView({
  report,
  onPage,
}: {
  report: VitalsReport;
  onPage: (path: string) => void;
}) {
  const [metric, setMetric] = useState<"lcp" | "inp" | "cls">("lcp");
  const pages = report.pages[metric];
  return (
    <div className="grid grid-cols-1 gap-y-12">
      <VitalTiles summary={report.summary} />
      {report.summary.count > 0 && (
        <ViewGroup title="各頁面" columns={1}>
          <section className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-[13px] font-medium text-muted-foreground">p75 最慢的頁面</h4>
              <Segmented label="指標" value={metric} options={pageMetrics} onChange={setMetric} />
            </div>
            {pages.length ? (
              <ul className="grid gap-1">
                {pages.map((row) => (
                  <li key={row.page.path}>
                    <button
                      type="button"
                      onClick={() => onPage(row.page.path)}
                      className="-mx-2 flex w-[calc(100%+1rem)] min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <PageLabel page={row.page} layout="stack" className="flex-1" />
                      <span className="shrink-0 text-right">
                        <span className="block font-medium tabular-nums">
                          {formatVital(metric, row.p75)}
                        </span>
                        <span className="flex items-center justify-end gap-2 text-xs text-muted-foreground tabular-nums">
                          <RatingBadge name={metric} value={row.p75} />
                          <span className={cn(row.count < 20 && "text-warning")}>
                            {row.count} 次
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">這段期間沒有資料</p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">量測少於 20 次的頁面數字容易浮動。</p>
          </section>
        </ViewGroup>
      )}
      {report.devices.length > 0 && (
        <ViewGroup title="各裝置的 LCP">
          <ul className="grid gap-2 text-sm">
            {report.devices.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-3">
                <span>{deviceName(row.label)}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  {formatVital("lcp", row.p75)}
                  <RatingBadge name="lcp" value={row.p75} />
                </span>
              </li>
            ))}
          </ul>
        </ViewGroup>
      )}
    </div>
  );
}
