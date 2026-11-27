import { cn } from "@/lib/utils";

export type TrendPoint = { day: string; value: number; detail?: string };

const short = (day: string) => day.slice(5).replace("-", "/");

/** Daily bars on a steady time axis; hovering a bar shows its day and value. */
export function TrendChart({
  points,
  label,
  unit,
}: {
  points: TrendPoint[];
  label: string;
  unit: string;
}) {
  const max = Math.max(1, ...points.map((point) => point.value));
  const peak = points.reduce(
    (best, point) => (point.value > best.value ? point : best),
    points[0] ?? { day: "", value: 0 },
  );
  const dense = points.length > 45;
  return (
    <figure className="mt-6" aria-label={label}>
      <div
        className={cn("flex h-36 items-end", dense ? "gap-px" : "gap-[3px] sm:gap-1")}
        aria-hidden
      >
        {points.map((point, index) => {
          const height = point.value ? Math.max(6, (point.value / max) * 100) : 2;
          return (
            <div key={point.day} className="group relative flex h-full min-w-0 flex-1 items-end">
              <div
                className={cn(
                  "w-full origin-bottom transition-colors motion-safe:animate-[rise_0.6s_cubic-bezier(0.22,1,0.36,1)_both]",
                  dense ? "rounded-t-[2px]" : "rounded-t-[4px]",
                  point.value ? "bg-primary/70 group-hover:bg-primary" : "bg-muted",
                )}
                style={{
                  height: `${height}%`,
                  animationDelay: `${Math.min(index, 60) * 10}ms`,
                }}
              />
              {/* Bars near the ends anchor their tip inward, so it never widens the page. */}
              <span
                className={cn(
                  "pointer-events-none absolute bottom-full z-10 mb-1.5 rounded-md",
                  index < points.length / 4
                    ? "left-0"
                    : index >= (points.length * 3) / 4
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2",
                  "hidden group-hover:block",
                )}
              >
                <span className="block rounded-md bg-foreground px-2 py-1 text-[11px] whitespace-nowrap text-background shadow-float">
                  {short(point.day)} · {point.value.toLocaleString("zh-TW")} {unit}
                  {point.detail ? ` · ${point.detail}` : ""}
                </span>
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="mt-2 flex justify-between gap-x-3 text-[11px] text-muted-foreground tabular-nums">
        <span>{points[0] && short(points[0].day)}</span>
        {peak.value > 0 && (
          <span>
            高峰 {short(peak.day)} · {peak.value.toLocaleString("zh-TW")} {unit}
          </span>
        )}
        <span>今天</span>
      </figcaption>
    </figure>
  );
}
