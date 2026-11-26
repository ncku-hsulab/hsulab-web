import type { ReactNode } from "react";
import { change } from "@/features/analytics/lib/report";
import { cn } from "@/lib/utils";

/** Small building blocks shared by the traffic and search sections. */

export function SectionHeading({
  id,
  title,
  source,
}: {
  id: string;
  title: string;
  source: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-lg font-semibold tracking-tight">
        {title}
      </h2>
      <p className="text-xs text-muted-foreground">資料來源：{source}</p>
    </div>
  );
}

export type Metric = {
  label: string;
  value: string;
  /** Current and previous raw values; omitted when a comparison means nothing. */
  compare?: { current: number; previous: number; lowerIsBetter?: boolean };
};

export function MetricRow({ metrics }: { metrics: Metric[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
      {metrics.map((metric) => (
        <div key={metric.label} className="min-w-0">
          <dt className="text-[13px] text-muted-foreground">{metric.label}</dt>
          <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl font-semibold tabular-nums">{metric.value}</span>
            {metric.compare && <Delta {...metric.compare} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Delta({
  current,
  previous,
  lowerIsBetter,
}: {
  current: number;
  previous: number;
  lowerIsBetter?: boolean;
}) {
  const ratio = change(current, previous);
  if (ratio === null || !Number.isFinite(ratio)) return null;
  const rounded = Math.round(ratio * 100);
  if (rounded === 0) return <span className="text-xs text-muted-foreground">持平</span>;
  const better = lowerIsBetter ? rounded < 0 : rounded > 0;
  return (
    <span
      className={cn("text-xs tabular-nums", better ? "text-primary" : "text-destructive")}
      title="與前一段相同長度的期間相比"
    >
      {rounded > 0 ? "↑" : "↓"} {Math.abs(rounded)}%
      <span className="sr-only">（與前一期相比）</span>
    </span>
  );
}

/** Top-N list with proportional bars, like the old popular-sections card. */
export function RankedList({
  title,
  rows,
  empty = "這段期間沒有資料",
}: {
  title: string;
  rows: { label: ReactNode; value: number; key: string }[];
  empty?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <section className="min-w-0">
      <h3 className="mb-3 text-[13px] font-medium text-muted-foreground">{title}</h3>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((row, index) => (
            <li key={row.key} className="grid gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{row.label}</span>
                <span className="font-medium tabular-nums">
                  {row.value.toLocaleString("zh-TW")}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div
                  className="h-full origin-left rounded-full bg-primary/75 motion-safe:animate-[grow_0.7s_cubic-bezier(0.22,1,0.36,1)_both]"
                  style={{
                    width: `${(row.value / max) * 100}%`,
                    animationDelay: `${index * 40}ms`,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

/** Shown in place of a section whose provider is not set up or not answering. */
export function SectionNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-card/60 px-5 py-6 text-sm">
      <p className="font-medium">{title}</p>
      <div className="mt-2 grid gap-2 text-pretty text-muted-foreground">{children}</div>
    </div>
  );
}

export const formatCount = (value: number) => Math.round(value).toLocaleString("zh-TW");
export const formatPercent = (ratio: number) => `${(ratio * 100).toFixed(1)}%`;

export function formatDuration(seconds: number) {
  const total = Math.round(seconds);
  if (total < 60) return `${total} 秒`;
  const minutes = Math.floor(total / 60);
  return `${minutes} 分 ${String(total % 60).padStart(2, "0")} 秒`;
}
