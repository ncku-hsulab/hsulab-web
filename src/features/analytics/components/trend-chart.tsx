import { motion, useReducedMotion } from "motion/react";
import { useId, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { ChartTip } from "./charts/chart-tip";

export type TrendPoint = { day: string; value: number; secondary?: number };

const short = (day: string) => day.slice(5).replace("-", "/");

/**
 * Daily views as translucent columns with visitors as a line on the same count axis.
 * Hover, tap or arrow keys move a crosshair; the tooltip gives the day and both numbers.
 */
export function TrendChart({
  points,
  label,
  primary = "瀏覽",
  secondary = "訪客",
}: {
  points: TrendPoint[];
  label: string;
  primary?: string;
  secondary?: string;
}) {
  const reduced = useReducedMotion();
  const gradient = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((point) => Math.max(point.value, point.secondary ?? 0)));
  const hasLine = points.some((point) => point.secondary !== undefined);
  const peak = points.reduce(
    (best, point) => (point.value > best.value ? point : best),
    points[0] ?? { day: "", value: 0 },
  );
  const width = points.length;
  const line = points
    .map((point, index) => `${index + 0.5},${100 - ((point.secondary ?? 0) / max) * 100}`)
    .join(" ");
  const onKey = (event: KeyboardEvent) => {
    if (!points.length) return;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (event.key === "Home") setActive(0);
    else if (event.key === "End") setActive(points.length - 1);
    else if (step)
      setActive((current) =>
        Math.min(points.length - 1, Math.max(0, (current ?? points.length) + step)),
      );
    else return;
    event.preventDefault();
  };
  const current = active === null ? null : points[active];
  return (
    <figure className="mt-9 min-w-0">
      {hasLine && (
        <figcaption className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-[3px] bg-[#2b7a52]/45" />
            {primary}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-3.5 rounded-full bg-[#d07a2c]" />
            {secondary}
          </span>
        </figcaption>
      )}
      <div
        // A slider over the days: arrow keys move the crosshair and the value text reads it.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the chart itself is the control
        role="slider"
        aria-label={`${label}，高峰 ${short(peak.day)} ${peak.value} 次；用左右鍵逐日查看`}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, points.length - 1)}
        aria-valuenow={active ?? points.length - 1}
        aria-valuetext={
          current
            ? `${short(current.day)}：${primary} ${current.value}${current.secondary !== undefined ? `，${secondary} ${current.secondary}` : ""}`
            : "移到圖上查看每日數字"
        }
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch") setActive(null);
        }}
        className="relative h-40 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background focus-visible:outline-none"
      >
        <div className={cn("flex h-full items-end", width > 45 ? "gap-px" : "gap-[3px] sm:gap-1")}>
          {points.map((point, index) => {
            const height = point.value ? Math.max(4, (point.value / max) * 100) : 1.5;
            return (
              <div
                key={point.day}
                className="relative flex h-full min-w-0 flex-1 items-end"
                onPointerEnter={() => setActive(index)}
                onPointerDown={() => setActive(index)}
              >
                {active === index && (
                  <span
                    aria-hidden
                    className="absolute inset-x-0 inset-y-0 rounded-[4px] bg-foreground/[0.04]"
                  />
                )}
                <motion.div
                  className={cn(
                    "w-full origin-bottom rounded-t-[4px] transition-colors",
                    point.value
                      ? active === index
                        ? "bg-[#2b7a52]/75"
                        : "bg-[#2b7a52]/40"
                      : "bg-muted",
                  )}
                  style={{ height: `${height}%` }}
                  initial={reduced ? false : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{
                    duration: 0.7,
                    delay: Math.min(index, 60) * 0.008,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                />
              </div>
            );
          })}
        </div>
        {hasLine && (
          <motion.svg
            aria-hidden
            initial={reduced ? false : { clipPath: "inset(0 100% 0 0)" }}
            animate={{ clipPath: "inset(0 0% 0 0)" }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.1 }}
            viewBox={`0 0 ${width} 100`}
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#d07a2c" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#d07a2c" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon points={`0.5,100 ${line} ${width - 0.5},100`} fill={`url(#${gradient})`} />
            <polyline
              points={line}
              fill="none"
              stroke="#d07a2c"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </motion.svg>
        )}
        {current && active !== null && (
          <ChartTip
            x={(active + 0.5) / points.length}
            lines={[
              short(current.day),
              `${primary} ${current.value.toLocaleString("zh-TW")}`,
              ...(current.secondary !== undefined
                ? [`${secondary} ${current.secondary.toLocaleString("zh-TW")}`]
                : []),
            ]}
          />
        )}
      </div>
      <div className="mt-2 flex justify-between gap-x-3 text-[11px] text-muted-foreground tabular-nums">
        <span>{points[0] && short(points[0].day)}</span>
        {peak.value > 0 && (
          <span>
            高峰 {short(peak.day)} · {peak.value.toLocaleString("zh-TW")}
          </span>
        )}
        <span>今天</span>
      </div>
    </figure>
  );
}
