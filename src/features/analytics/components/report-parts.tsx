import type { ReactNode } from "react";
import { change } from "@/features/analytics/lib/report";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { InfoTip } from "@/features/booking/components/info-tip";

/** Small building blocks shared by the traffic and search sections. */

/** The source and its caveats, quietly under a tab's content. */
export function SourceNote({ source, children }: { source: string; children?: ReactNode }) {
  return (
    <p className="mt-10 max-w-2xl text-xs leading-relaxed text-pretty text-muted-foreground">
      資料來源：{source}。{children}
    </p>
  );
}

export type Metric = {
  label: string;
  value: string;
  /** A short explanation behind ⓘ. */
  info?: ReactNode;
  /** Current and previous raw values; omitted when a comparison means nothing. */
  compare?: { current: number; previous: number; lowerIsBetter?: boolean };
};

/** Supporting numbers inside a tab; the page's key numbers sit above the tabs. */
export function MetricRow({ metrics, children }: { metrics: Metric[]; children?: ReactNode }) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-4">
      {metrics.map((metric) => (
        <div key={metric.label} className="min-w-0">
          <dt className="flex h-5 items-center gap-0.5 text-[12.5px] text-muted-foreground">
            {metric.label}
            {metric.info && (
              <InfoTip label={metric.label} className="size-6">
                {metric.info}
              </InfoTip>
            )}
          </dt>
          <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-semibold tabular-nums">{metric.value}</span>
            {metric.compare && <Delta {...metric.compare} />}
          </dd>
        </div>
      ))}
      {children}
    </dl>
  );
}

export function Delta({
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
  info,
  unit,
}: {
  title: string;
  /** `title` is the full text of a label that may be cut short; `onSelect` opens a detail. */
  rows: {
    label: ReactNode;
    value: number;
    key: string;
    title?: string;
    onSelect?: () => void;
    selectLabel?: string;
  }[];
  empty?: string;
  /** A short explanation behind ⓘ beside the title. */
  info?: ReactNode;
  /** Shown after each value for screen readers, e.g. 「次」. */
  unit?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <section className="min-w-0">
      <div className="mb-3 flex min-h-7 items-center gap-1">
        <h3 className="text-[13px] font-medium text-muted-foreground">{title}</h3>
        {info && <InfoTip label={title}>{info}</InfoTip>}
      </div>
      {rows.length ? (
        <ul className="grid grid-cols-1 gap-3">
          {rows.map((row, index) => {
            const label = (
              <span className="block min-w-0 flex-1 truncate" title={row.title}>
                {row.label}
              </span>
            );
            return (
              <li key={row.key} className="grid min-w-0 grid-cols-1 gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  {row.onSelect ? (
                    <button
                      type="button"
                      onClick={row.onSelect}
                      aria-label={row.selectLabel}
                      className="-mx-1 flex min-w-0 flex-1 overflow-hidden rounded-md px-1 text-left hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {label}
                    </button>
                  ) : (
                    label
                  )}
                  <span className="shrink-0 font-medium tabular-nums">
                    {row.value.toLocaleString("zh-TW")}
                    {unit && <span className="sr-only"> {unit}</span>}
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
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

/** A titled group of lists in a detailed view; lists sit in up to three columns. */
export function ViewGroup({
  title,
  children,
  columns = 3,
}: {
  title: string;
  children: ReactNode;
  columns?: 1 | 3;
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <h3 className="mb-5 text-sm font-semibold">{title}</h3>
      <div
        className={cn(
          "grid grid-cols-1 gap-x-12 gap-y-9",
          columns === 3 && "md:grid-cols-2 xl:grid-cols-3",
        )}
      >
        {children}
      </div>
    </section>
  );
}

/**
 * A tab that has nothing to show yet: one line saying why. Setup steps are long and only
 * needed once, so they open in a dialog behind 「設定說明」 instead of filling the page.
 */
export function SectionNotice({
  title,
  summary,
  setup,
}: {
  title: string;
  summary?: ReactNode;
  /** Step-by-step setup, shown on demand. */
  setup?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl bg-muted/45 px-5 py-4 text-sm">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {summary && <p className="mt-0.5 text-pretty text-muted-foreground">{summary}</p>}
      </div>
      {setup && (
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm" className="rounded-full">
              設定說明
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 text-sm leading-relaxed text-pretty text-muted-foreground">
              {setup}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** Inline code in setup steps; long names and values wrap instead of widening the page. */
export function Code({ children }: { children: string }) {
  return (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[12px] [overflow-wrap:anywhere] text-foreground">
      {children}
    </code>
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
