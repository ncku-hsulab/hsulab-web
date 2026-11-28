import { motion, useReducedMotion } from "motion/react";
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import {
  vitalRating,
  vitalThresholds,
  type Percentiles,
  type VitalName,
  type VitalRating,
} from "@/features/analytics/lib/insights";
import { status } from "@/features/analytics/lib/chart-colors";
import { Hint } from "./hint";

export const ratingText: Record<VitalRating, { label: string; Icon: typeof CircleCheck }> = {
  good: { label: "良好", Icon: CircleCheck },
  "needs-improvement": { label: "需要改善", Icon: CircleAlert },
  poor: { label: "不佳", Icon: CircleX },
};

export function formatVital(name: VitalName, value: number) {
  if (name === "cls") return value.toFixed(2);
  if (value >= 1000) return `${(value / 1000).toFixed(1)} 秒`;
  return `${Math.round(value)} 毫秒`;
}

/** INP is 0 when nobody clicked or typed: that is "not measured", not "instant". */
export const measured = (name: VitalName, value: Percentiles) =>
  !(name === "inp" && value.p75 === 0 && value.p95 === 0);

export function RatingBadge({ name, value }: { name: VitalName; value: number }) {
  const rating = vitalRating(name, value);
  const { label, Icon } = ratingText[rating];
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
      <Icon className="size-3.5" style={{ color: status[rating].ink }} aria-hidden />
      {label}
    </span>
  );
}

/** The scale end: the poor threshold and half again, so the zones read in proportion. */
const scaleEnd = (name: VitalName) => vitalThresholds[name][1] * 1.5;

/**
 * A half-circle gauge: green, amber and red zones at Google's thresholds, the needle at
 * p75. The zones carry their names in the tooltip and the threshold values are printed.
 */
export function VitalGauge({ name, value }: { name: VitalName; value: Percentiles }) {
  const reduced = useReducedMotion();
  const [good, poor] = vitalThresholds[name];
  const end = scaleEnd(name);
  const at = (point: number) => Math.min(1, Math.max(0, point / end));
  const angle = (share: number) => Math.PI * (1 - share);
  const point = (share: number, radius: number) => ({
    x: 60 + radius * Math.cos(angle(share)),
    y: 60 - radius * Math.sin(angle(share)),
  });
  const arc = (from: number, to: number) => {
    const a = point(from, 48);
    const b = point(to, 48);
    return `M${a.x},${a.y} A48,48 0 0 1 ${b.x},${b.y}`;
  };
  const zones: [VitalRating, number, number][] = [
    ["good", 0, at(good)],
    ["needs-improvement", at(good), at(poor)],
    ["poor", at(poor), 1],
  ];
  const needle = at(value.p75);
  const tip = (share: number) => point(share, 40);
  const tick = (share: number, text: string) => {
    const p = point(share, 58);
    return (
      <text x={p.x} y={p.y} textAnchor="middle" className="fill-muted-foreground text-[6.5px]">
        {text}
      </text>
    );
  };
  return (
    <svg viewBox="0 -2 120 72" className="w-full max-w-[220px]" aria-hidden>
      {zones.map(([rating, from, to]) => (
        <path
          key={rating}
          d={arc(from + 0.006, to - 0.006)}
          fill="none"
          stroke={status[rating].ink}
          strokeOpacity={0.28}
          strokeWidth={9}
          strokeLinecap="butt"
        />
      ))}
      {tick(at(good), formatVital(name, good).replace(" ", ""))}
      {tick(at(poor), formatVital(name, poor).replace(" ", ""))}
      <motion.line
        x1="60"
        y1="60"
        stroke="var(--foreground)"
        strokeWidth={2.2}
        strokeLinecap="round"
        initial={reduced ? false : { x2: tip(0).x, y2: tip(0).y }}
        animate={{ x2: tip(needle).x, y2: tip(needle).y }}
        transition={{ duration: 0.9, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      />
      <circle cx="60" cy="60" r="4" fill="var(--foreground)" />
    </svg>
  );
}

/**
 * A slim threshold track: zones in soft status colours, a translucent bar from p50 to p95
 * (where most views fall) and a dot at p75. Used per page and per device.
 */
export function VitalTrack({
  name,
  value,
  label,
}: {
  name: VitalName;
  value: Percentiles;
  label: string;
}) {
  const reduced = useReducedMotion();
  const [good, poor] = vitalThresholds[name];
  const end = scaleEnd(name);
  const at = (point: number) => `${Math.min(100, Math.max(0, (point / end) * 100))}%`;
  const summary = `${label}：p75 ${formatVital(name, value.p75)}（${ratingText[vitalRating(name, value.p75)].label}）；一半的瀏覽在 ${formatVital(name, value.p50)} 內，最慢 5% 約 ${formatVital(name, value.p95)}`;
  return (
    <Hint content={summary}>
      <button
        type="button"
        aria-label={summary}
        className="relative block h-3 w-full cursor-default rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span
          className="absolute inset-y-[3px] flex w-full gap-[2px] overflow-hidden rounded-full"
          aria-hidden
        >
          <span style={{ width: at(good), background: status.good.fill }} />
          <span
            style={{
              width: `calc(${at(poor)} - ${at(good)})`,
              background: status["needs-improvement"].fill,
            }}
          />
          <span className="flex-1" style={{ background: status.poor.fill }} />
        </span>
        <motion.span
          aria-hidden
          className="absolute inset-y-[3px] rounded-full bg-foreground/20"
          style={{ left: at(value.p50) }}
          initial={reduced ? false : { width: 0 }}
          animate={{ width: `calc(${at(value.p95)} - ${at(value.p50)})` }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.span
          aria-hidden
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background"
          style={{ background: status[vitalRating(name, value.p75)].ink }}
          initial={reduced ? false : { left: "0%" }}
          animate={{ left: at(value.p75) }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </button>
    </Hint>
  );
}
