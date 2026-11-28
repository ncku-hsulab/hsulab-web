import type { ReactNode } from "react";
import { InfoTip } from "@/features/booking/components/info-tip";
import { cn } from "@/lib/utils";
import { Hint } from "./hint";

export type RankedRow = {
  key: string;
  label: ReactNode;
  /** Plain text of the label, for the tooltip and screen readers. */
  text: string;
  value: number;
  /** A small mark before the label: a flag, a host monogram. */
  lead?: ReactNode;
  onSelect?: () => void;
};

/** Section heading of a chart or list, with an optional longer explanation behind ⓘ. */
export function ChartTitle({ title, info }: { title: string; info?: ReactNode }) {
  return (
    <div className="mb-3 flex min-h-7 items-center gap-1">
      <h3 className="text-[13px] font-medium text-muted-foreground">{title}</h3>
      {info && <InfoTip label={title}>{info}</InfoTip>}
    </div>
  );
}

/** A translucent bar behind a row or cell: its share of the largest value, grown in. */
export function InlineBar({
  share,
  index = 0,
  align = "left",
  className,
}: {
  share: number;
  index?: number;
  /** "right" grows leftwards from a right-aligned number, as in table cells. */
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-y-0.5 rounded-lg bg-[#2b7a52]/[0.13] transition-colors motion-safe:animate-[grow_0.8s_var(--ease-out)_both]",
        align === "left" ? "left-0 origin-left" : "right-0 origin-right",
        className,
      )}
      style={{
        width: `${Math.max(share > 0 ? 2 : 0, share * 100)}%`,
        animationDelay: `${Math.min(index, 12) * 45}ms`,
      }}
    />
  );
}

/**
 * Top-N rows with the bar behind each row, so the name and its magnitude read together.
 * Every row explains itself in a tooltip (value and share); rows with `onSelect` open
 * a detail.
 */
export function RankedBars({
  title,
  info,
  rows,
  empty = "這段期間沒有資料",
  unit = "",
}: {
  title: string;
  info?: ReactNode;
  rows: RankedRow[];
  empty?: ReactNode;
  /** After the number in the tooltip: 「次」, 「位訪客」. */
  unit?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return (
    <section className="min-w-0">
      <ChartTitle title={title} info={info} />
      {rows.length ? (
        <ul className="grid grid-cols-1 gap-0.5">
          {rows.map((row, index) => {
            const share = total ? Math.round((row.value / total) * 100) : 0;
            const tip = `${row.text}：${row.value.toLocaleString("zh-TW")}${unit ? ` ${unit}` : ""}（占 ${share}%）`;
            const body = (
              <>
                <InlineBar
                  share={row.value / max}
                  index={index}
                  className="group-hover:bg-[#2b7a52]/[0.24]"
                />
                <span className="relative flex min-w-0 flex-1 items-center gap-2">
                  {row.lead}
                  <span className="block min-w-0 flex-1 truncate">{row.label}</span>
                </span>
                <span className="relative shrink-0 font-medium tabular-nums">
                  {row.value.toLocaleString("zh-TW")}
                </span>
              </>
            );
            const className =
              "group relative flex min-h-9 w-full min-w-0 items-center gap-3 rounded-lg px-2.5 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
            return (
              <li key={row.key} className="min-w-0">
                <Hint content={row.onSelect ? `${tip} · 點選查看這頁` : tip}>
                  {row.onSelect ? (
                    <button type="button" onClick={row.onSelect} className={className}>
                      {body}
                    </button>
                  ) : (
                    <button type="button" className={cn(className, "cursor-default")}>
                      {body}
                    </button>
                  )}
                </Hint>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-pretty text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}
