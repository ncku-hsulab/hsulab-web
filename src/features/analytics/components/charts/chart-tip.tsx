/**
 * The tooltip inside a chart (crosshair charts track the pointer and arrow keys
 * themselves): the same black tooltip as elsewhere, kept inside the chart's width and
 * read out politely to screen readers.
 */
export function ChartTip({ x, lines, top = 0 }: { x: number; lines: string[]; top?: number }) {
  const edge = x < 0.2 ? "left" : x > 0.8 ? "right" : "center";
  return (
    <output
      aria-live="polite"
      className="pointer-events-none absolute z-10 rounded-md bg-foreground px-3 py-1.5 text-xs leading-relaxed whitespace-nowrap text-background shadow-float"
      style={{
        top: `calc(${top}px - 8px)`,
        left: `${x * 100}%`,
        transform: `translate(${edge === "left" ? "-12px" : edge === "right" ? "calc(-100% + 12px)" : "-50%"}, -100%)`,
      }}
    >
      <span className="block font-medium">{lines[0]}</span>
      {lines.slice(1).map((line) => (
        <span key={line} className="block tabular-nums opacity-85">
          {line}
        </span>
      ))}
    </output>
  );
}
