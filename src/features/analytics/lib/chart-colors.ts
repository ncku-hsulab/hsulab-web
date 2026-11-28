/**
 * Chart colours. Categorical slots are tuned to the workspace's moss green and validated
 * with the dataviz skill's checker against the paper surface #f6f5f0 (lightness band,
 * chroma floor, adjacent CVD ΔE ≥ 9, normal-vision ΔE ≥ 23). Two slots sit just under 3:1,
 * so every categorical chart prints its labels and values beside the marks. Past five
 * categories the rest fold into 其他. Status colours are the workspace's own and always come
 * with an icon and a word.
 */
export const categorical = ["#2b7a52", "#d07a2c", "#3b7bbf", "#b98d12", "#9b5fb5"] as const;
export const otherColor = "#a7a89d";

export const status = {
  good: { ink: "var(--success)", fill: "var(--success-soft)" },
  "needs-improvement": { ink: "var(--warning)", fill: "var(--warning-soft)" },
  poor: { ink: "var(--destructive)", fill: "#f6dedb" },
} as const;

export type Slice = { key: string; label: string; value: number; color: string };

/** Top `slots` rows keep their colour in order; the rest become one 其他 slice. */
export function foldOther(
  rows: { key: string; label: string; value: number }[],
  slots = 5,
): Slice[] {
  const sorted = [...rows].filter((row) => row.value > 0).sort((a, b) => b.value - a.value);
  const kept: Slice[] = sorted
    .slice(0, slots)
    .map((row, index) => ({ ...row, color: categorical[index] ?? otherColor }));
  const rest = sorted.slice(slots).reduce((sum, row) => sum + row.value, 0);
  return rest > 0
    ? [...kept, { key: "__other", label: "其他", value: rest, color: otherColor }]
    : kept;
}
