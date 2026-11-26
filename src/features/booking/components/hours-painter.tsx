import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { WeeklyRule } from "@/features/booking/lib/booking-availability";
import { applyStroke, weekOrder as order, type Cell } from "@/features/booking/lib/hours-stroke";

const cell = 30; // minutes
const names = ["日", "一", "二", "三", "四", "五", "六"];

/** Half-hour cells per weekday, from rules (any 15-minute overlap marks the cell). */
function toCells(rules: WeeklyRule[]) {
  return Array.from({ length: 7 }, (_, weekday) =>
    Array.from({ length: 48 }, (_, index) =>
      rules.some(
        (rule) =>
          rule.weekday === weekday &&
          rule.startMinute < (index + 1) * cell &&
          rule.endMinute > index * cell,
      ),
    ),
  );
}

/** Contiguous painted cells back into rules. */
export function cellsToRules(cells: boolean[][]): WeeklyRule[] {
  return cells.flatMap((day, weekday) => {
    const rules: WeeklyRule[] = [];
    let start: number | null = null;
    day.forEach((on, index) => {
      if (on && start === null) start = index;
      if ((!on || index === 47) && start !== null) {
        const end = on && index === 47 ? 48 : index;
        rules.push({ weekday, startMinute: start * cell, endMinute: end * cell });
        start = null;
      }
    });
    return rules;
  });
}

/**
 * Drag to paint working hours across hours and days (a rectangle from where the stroke
 * started). A stroke from a painted cell clears while it stays on painted time and paints
 * once it reaches empty time. Touch paints instead of scrolling inside the grid.
 */
export function HoursPainter({
  rules,
  onChange,
  fullDay,
}: {
  rules: WeeklyRule[];
  onChange: (rules: WeeklyRule[]) => void;
  fullDay: boolean;
}) {
  const [cells, setCells] = useState(() => toCells(rules));
  // The cells when the stroke started, where it started, and what it shows now; events can
  // outrun re-renders during a fast drag.
  const stroke = useRef<{ base: boolean[][]; origin: Cell; cells: boolean[][] } | null>(null);
  const [synced, setSynced] = useState(rules);
  if (synced !== rules) {
    setSynced(rules);
    setCells(toCells(rules));
  }
  const first = fullDay ? 0 : 12; // 06:00
  const end24 = fullDay ? 48 : 44; // 22:00
  const rows = Array.from({ length: end24 - first }, (_, index) => first + index);

  const apply = (current: Cell) => {
    const active = stroke.current;
    if (!active) return;
    active.cells = applyStroke(active.base, active.origin, current);
    setCells(active.cells);
  };
  const target = (x: number, y: number) => {
    const element = document.elementFromPoint(x, y) as HTMLElement | null;
    const weekday = element?.dataset.weekday;
    const index = element?.dataset.index;
    return weekday && index ? { weekday: Number(weekday), index: Number(index) } : null;
  };
  const end = () => {
    const active = stroke.current;
    if (!active) return;
    stroke.current = null;
    onChange(cellsToRules(active.cells));
  };

  return (
    <div className="select-none">
      <div className="grid grid-cols-[2.5rem_repeat(7,1fr)] gap-x-1 pb-1 text-center text-[11px] text-muted-foreground">
        <span />
        {order.map((weekday) => (
          <span key={weekday}>週{names[weekday]}</span>
        ))}
      </div>
      {/* Pointer painting only; the exact-time list beside it is the accessible editor. */}
      <div
        aria-hidden
        className="grid touch-none grid-cols-[2.5rem_repeat(7,1fr)] gap-x-1"
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") end();
        }}
        onPointerMove={(event) => {
          if (!stroke.current) return;
          const hit = target(event.clientX, event.clientY);
          if (hit) apply(hit);
        }}
      >
        {rows.map((index) => (
          <div key={index} className="contents">
            <span className="pr-1 text-right font-mono text-[10px] leading-3 text-muted-foreground">
              {index % 2 === 0 ? `${String(index / 2).padStart(2, "0")}:00` : ""}
            </span>
            {order.map((weekday) => {
              const on = cells[weekday]![index]!;
              return (
                <div
                  key={weekday}
                  data-on={on}
                  data-weekday={weekday}
                  data-index={index}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    // Moves bubble to the grid, which follows the finger cell by cell.
                    stroke.current = { base: cells, origin: { weekday, index }, cells };
                    apply({ weekday, index });
                  }}
                  className={cn(
                    "h-3.5 transition-colors",
                    index % 2 === 0 ? "rounded-t-[3px]" : "mb-px rounded-b-[3px]",
                    on ? "bg-primary" : "bg-muted hover:bg-muted-foreground/20",
                  )}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
