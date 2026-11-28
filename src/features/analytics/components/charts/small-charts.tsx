import { motion, useReducedMotion } from "motion/react";
import { useId, type ReactNode } from "react";
import { Hint } from "./hint";
import { ChartTitle } from "./ranked-bars";

/** A daily line without axes, for a KPI card; the last day is marked. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const reduced = useReducedMotion();
  // A stretched SVG with a non-scaling stroke cannot draw by pathLength; reveal it instead.
  const id = useId();
  const max = Math.max(1, ...values);
  const width = Math.max(1, values.length - 1);
  const points = values.map((value, index) => `${index},${28 - (value / max) * 24}`).join(" ");
  return (
    <motion.svg
      viewBox={`0 0 ${width} 30`}
      preserveAspectRatio="none"
      className={className}
      aria-hidden
      initial={reduced ? false : { clipPath: "inset(0 100% 0 0)" }}
      animate={{ clipPath: "inset(0 0% 0 0)" }}
      transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#2b7a52" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2b7a52" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,30 ${points} ${width},30`} fill={`url(#${id})`} />
      <polyline
        points={points}
        fill="none"
        stroke="#2b7a52"
        strokeWidth={1.75}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </motion.svg>
  );
}

export type Column = { key: string; label: string; value: number; detail?: string };

/** A few vertical columns (screen-size classes): translucent, labelled, each with a tooltip. */
export function ColumnChart({
  title,
  info,
  columns,
  unit,
  empty = "這段期間沒有資料",
}: {
  title: string;
  info?: ReactNode;
  columns: Column[];
  unit: string;
  empty?: ReactNode;
}) {
  const reduced = useReducedMotion();
  const max = Math.max(1, ...columns.map((column) => column.value));
  const total = columns.reduce((sum, column) => sum + column.value, 0);
  return (
    <section className="min-w-0">
      <ChartTitle title={title} info={info} />
      {!total ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="flex h-44 items-end gap-3">
          {columns.map((column, index) => (
            <Hint
              key={column.key}
              content={`${column.label}：${column.value.toLocaleString("zh-TW")} ${unit}（${Math.round((column.value / total) * 100)}%）${column.detail ? `；${column.detail}` : ""}`}
            >
              <button
                type="button"
                className="group flex h-full min-w-0 flex-1 cursor-default flex-col items-center justify-end gap-1.5 rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="text-xs font-medium tabular-nums">
                  {Math.round((column.value / total) * 100)}%
                </span>
                <motion.span
                  aria-hidden
                  className="w-full origin-bottom rounded-t-lg bg-[#2b7a52]/35 transition-colors group-hover:bg-[#2b7a52]/60"
                  style={{
                    height: `${Math.max(3, (column.value / max) * 100)}%`,
                    maxHeight: "calc(100% - 3rem)",
                  }}
                  initial={reduced ? false : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.7, delay: index * 0.07, ease: [0.22, 1, 0.36, 1] }}
                />
                <span className="w-full truncate text-center text-[11.5px] text-muted-foreground">
                  {column.label}
                </span>
              </button>
            </Hint>
          ))}
        </div>
      )}
    </section>
  );
}

/** A host's first letter in a soft circle: a favicon stand-in that loads nothing. */
export function HostBadge({ host }: { host: string }) {
  const name = host.replace(/^www\./, "");
  return (
    <span
      aria-hidden
      className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground uppercase"
    >
      {name.charAt(0) || "?"}
    </span>
  );
}
