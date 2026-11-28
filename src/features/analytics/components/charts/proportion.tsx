import { motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import type { Slice } from "@/features/analytics/lib/chart-colors";
import { cn } from "@/lib/utils";
import { Hint } from "./hint";
import { ChartTitle } from "./ranked-bars";

const percent = (value: number, total: number) =>
  total ? `${Math.round((value / total) * 100)}%` : "0%";

/** Legend rows: swatch, name, share and count; each explains itself in a tooltip. */
function Legend({
  slices,
  total,
  unit,
  active,
  onActive,
  columns = 1,
}: {
  slices: Slice[];
  total: number;
  unit: string;
  active: string | null;
  onActive: (key: string | null) => void;
  columns?: 1 | 2;
}) {
  return (
    <ul
      className={cn("grid min-w-0 gap-0.5 text-sm", columns === 2 && "sm:grid-cols-2 sm:gap-x-6")}
    >
      {slices.map((slice) => (
        <li key={slice.key} className="min-w-0">
          <Hint
            content={`${slice.label}：${slice.value.toLocaleString("zh-TW")} ${unit}（${percent(slice.value, total)}）`}
          >
            <button
              type="button"
              onPointerEnter={() => onActive(slice.key)}
              onPointerLeave={() => onActive(null)}
              onFocus={() => onActive(slice.key)}
              onBlur={() => onActive(null)}
              className={cn(
                "flex min-h-8 w-full min-w-0 cursor-default items-center gap-2 rounded-md px-1.5 text-left transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active && active !== slice.key && "opacity-45",
              )}
            >
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: slice.color }}
              />
              <span className="min-w-0 flex-1 truncate">{slice.label}</span>
              <span className="shrink-0 font-medium tabular-nums">
                {percent(slice.value, total)}
              </span>
              <span className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {slice.value.toLocaleString("zh-TW")}
              </span>
            </button>
          </Hint>
        </li>
      ))}
    </ul>
  );
}

/**
 * A donut for a whole split into a few parts (devices, browsers, systems): the centre
 * names the largest part — or the hovered one — and the legend carries every value.
 */
export function Donut({
  title,
  info,
  slices,
  unit = "位訪客",
  empty = "這段期間沒有資料",
}: {
  title: string;
  info?: ReactNode;
  slices: Slice[];
  unit?: string;
  empty?: ReactNode;
}) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const gap = slices.length > 1 ? 2.2 : 0;
  // Where each slice starts along the ring.
  const starts = slices.reduce<number[]>(
    (list, slice, index) => [
      ...list,
      index ? list[index - 1]! + (slices[index - 1]!.value / total) * circumference : 0,
    ],
    [],
  );
  const focus = slices.find((slice) => slice.key === active) ?? slices[0];
  return (
    <section className="min-w-0">
      <ChartTitle title={title} info={info} />
      {!total ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="grid min-w-0 grid-cols-[8rem_minmax(0,1fr)] items-center gap-5 md:grid-cols-1 md:justify-items-center">
          <div className="relative size-32 shrink-0 md:size-36">
            <svg
              viewBox="0 0 100 100"
              className="size-full -rotate-90"
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an SVG chart
              role="img"
              aria-label={`${title}：${slices.map((slice) => `${slice.label} ${percent(slice.value, total)}`).join("、")}`}
            >
              {slices.map((slice, index) => {
                const length = (slice.value / total) * circumference;
                const dash = Math.max(0.5, length - gap);
                const start = starts[index] ?? 0;
                return (
                  <motion.circle
                    key={slice.key}
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={active === slice.key ? 15 : 12}
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={-start}
                    opacity={active && active !== slice.key ? 0.35 : 0.9}
                    onPointerEnter={() => setActive(slice.key)}
                    onPointerLeave={() => setActive(null)}
                    initial={reduced ? false : { strokeDasharray: `0 ${circumference}` }}
                    animate={{ strokeDasharray: `${dash} ${circumference}` }}
                    transition={{ duration: 0.8, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] }}
                    style={{ transition: "stroke-width 160ms, opacity 160ms" }}
                  />
                );
              })}
            </svg>
            {focus && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 grid place-content-center text-center"
              >
                <span className="text-lg leading-tight font-semibold tabular-nums">
                  {percent(focus.value, total)}
                </span>
                <span className="mx-auto max-w-20 truncate text-[11px] text-muted-foreground">
                  {focus.label}
                </span>
              </div>
            )}
          </div>
          <div className="w-full min-w-0">
            <Legend
              slices={slices}
              total={total}
              unit={unit}
              active={active}
              onActive={setActive}
            />
          </div>
        </div>
      )}
    </section>
  );
}

/** One whole as a single thin bar split into parts, with the legend beneath. */
export function ProportionBar({
  title,
  info,
  slices,
  unit = "位訪客",
  empty = "這段期間沒有資料",
}: {
  title: string;
  info?: ReactNode;
  slices: Slice[];
  unit?: string;
  empty?: ReactNode;
}) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  return (
    <section className="min-w-0">
      <ChartTitle title={title} info={info} />
      {!total ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <>
          <div className="mb-3 flex h-3 w-full gap-[2px] overflow-hidden rounded-full" aria-hidden>
            {slices.map((slice, index) => (
              <motion.span
                key={slice.key}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{
                  background: slice.color,
                  opacity: active && active !== slice.key ? 0.3 : 0.85,
                  transition: "opacity 160ms",
                }}
                onPointerEnter={() => setActive(slice.key)}
                onPointerLeave={() => setActive(null)}
                initial={reduced ? false : { width: 0 }}
                animate={{ width: `${(slice.value / total) * 100}%` }}
                transition={{ duration: 0.8, delay: index * 0.06, ease: [0.22, 1, 0.36, 1] }}
              />
            ))}
          </div>
          <Legend slices={slices} total={total} unit={unit} active={active} onActive={setActive} />
        </>
      )}
    </section>
  );
}
