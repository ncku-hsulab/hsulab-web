import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { WeeklyRule } from "@/features/booking/lib/booking-availability";

const cell = 30; // minutes
const order = [1, 2, 3, 4, 5, 6, 0]; // Monday first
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
 * Drag to paint working hours: press on a free cell to add, on a painted one to erase,
 * then drag across hours and days. Touch paints instead of scrolling inside the grid.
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
  const paint = useRef<boolean | null>(null);
  // The stroke's cells as painted so far; events can outrun re-renders during a fast drag.
  const painted = useRef(cells);
  const [synced, setSynced] = useState(rules);
  if (synced !== rules) {
    setSynced(rules);
    setCells(toCells(rules));
  }
  const first = fullDay ? 0 : 12; // 06:00
  const end24 = fullDay ? 48 : 44; // 22:00
  const rows = Array.from({ length: end24 - first }, (_, index) => first + index);

  const last = useRef<{ weekday: number; index: number } | null>(null);
  // Fast drags skip cells between move events: fill the whole span from the last cell.
  const apply = (weekday: number, index: number) => {
    if (paint.current === null) return;
    const from = last.current ?? { weekday, index };
    last.current = { weekday, index };
    const columns = [order.indexOf(from.weekday), order.indexOf(weekday)].sort((a, b) => a - b);
    const rows = [from.index, index].sort((a, b) => a - b);
    const next = painted.current.map((day) => [...day]);
    for (let column = columns[0]!; column <= columns[1]!; column++)
      for (let row = rows[0]!; row <= rows[1]!; row++) next[order[column]!]![row] = paint.current;
    painted.current = next;
    setCells(next);
  };
  const target = (x: number, y: number) => {
    const element = document.elementFromPoint(x, y) as HTMLElement | null;
    const weekday = element?.dataset.weekday;
    const index = element?.dataset.index;
    return weekday && index ? { weekday: Number(weekday), index: Number(index) } : null;
  };
  const end = () => {
    if (paint.current === null) return;
    paint.current = null;
    last.current = null;
    onChange(cellsToRules(painted.current));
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
          if (paint.current === null) return;
          const hit = target(event.clientX, event.clientY);
          if (hit) apply(hit.weekday, hit.index);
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
                    paint.current = !on;
                    painted.current = cells;
                    apply(weekday, index);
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
