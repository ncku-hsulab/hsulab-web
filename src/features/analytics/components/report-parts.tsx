import type { ReactNode } from "react";
import { change } from "@/features/analytics/lib/report";
import { Button } from "@ncku-hsulab/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@ncku-hsulab/ui/dialog";
import { cn } from "@/lib/utils";
import { CountUp } from "./charts/count-up";
import { Hint, Term } from "./charts/hint";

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
  /** The raw number (counts up) and how to print it. */
  value: number;
  format: (value: number) => string;
  /** What the number means, in the black tooltip on the label. */
  explain: ReactNode;
  /** Current and previous raw values; omitted when a comparison means nothing. */
  compare?: { current: number; previous: number; lowerIsBetter?: boolean };
};

/** Supporting numbers inside a tab; the page's key numbers sit above the tabs. */
export function MetricRow({ metrics, children }: { metrics: Metric[]; children?: ReactNode }) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-5">
      {metrics.map((metric) => (
        <div key={metric.label} className="min-w-0">
          <dt className="text-[12.5px] text-muted-foreground">
            <Term label={metric.label} explain={metric.explain} />
          </dt>
          <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-xl font-semibold tracking-tight">
              <CountUp value={metric.value} format={metric.format} />
            </span>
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
    <Hint
      content={`與前一段相同長度的期間相比${rounded > 0 ? "增加" : "減少"} ${Math.abs(rounded)}%`}
    >
      <button
        type="button"
        className={cn(
          "cursor-help rounded-sm text-xs tabular-nums focus-visible:outline-none focus-visible:underline focus-visible:decoration-current focus-visible:decoration-solid focus-visible:decoration-2 focus-visible:underline-offset-4",
          better ? "text-success" : "text-destructive",
        )}
      >
        {rounded > 0 ? "↑" : "↓"} {Math.abs(rounded)}%
        <span className="sr-only">（與前一期相比）</span>
      </button>
    </Hint>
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
          <DialogContent className="max-h-[min(85dvh,calc(var(--dialog-viewport-height,100dvh)-2rem))] overflow-y-auto sm:max-w-lg">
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
