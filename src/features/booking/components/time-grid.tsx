import { motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import {
  addDays,
  dayKey,
  dayStart,
  layoutDay,
  timeLabel,
} from "@/features/booking/lib/calendar-view";

import type { BookingCategory } from "@/features/booking/lib/booking-categories";
import { categoryFill, categoryStripes } from "./category-tag";

export type GridItem = {
  key: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  location?: string | null;
  /** "other": someone else's public event; "private": someone's private (busy) time. */
  tone: "booking" | "busy" | "free" | "tentative" | "other" | "private" | "draft";
  /** A meeting's category colours it, solid or (waiting for an answer) striped. */
  category?: BookingCategory;
  /** Not opened on click (other people's events). */
  readOnly?: boolean;
};

const hourHeight = 48;
const snap = 15 * 60_000;
type Selection = { day: string; anchor: number; current: number; hourOnTap: boolean };

function minutesAt(event: PointerEvent<HTMLElement>, day: string) {
  const rect = event.currentTarget.getBoundingClientRect();
  const ratio = Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1);
  const start = dayStart(day).getTime();
  const end = dayStart(addDays(day, 1)).getTime();
  return Math.floor((start + ratio * (end - start)) / snap) * snap;
}

/**
 * Day and week timeline. Mouse: drag over empty time to select, or double-click for an
 * hour. Touch: press and hold (≈0.3 s) on empty time, then drag; scrolling stays
 * normal until the hold is recognised. Selections snap to 15 minutes.
 */
export function TimeGrid({
  days,
  items,
  now,
  onOpen,
  onCreate,
  busy,
  showDayHeader = true,
  shade = [],
  focus,
}: {
  days: string[];
  items: GridItem[];
  now: Date;
  onOpen: (key: string) => void;
  onCreate: (range: { startsAt: Date; endsAt: Date }) => void;
  busy?: boolean;
  /** Off when a week strip above already names the day. */
  showDayHeader?: boolean;
  /** The hour to open at, and to scroll to whenever the key changes. */
  focus?: { key: string; hour: number };
  /** Hatched background: outside someone's working hours; with a label, their time off. */
  shade?: { startsAt: string | Date; endsAt: string | Date; label?: string }[];
}) {
  const reduced = useReducedMotion();
  const scroller = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const hold = useRef<{ timer: number; x: number; y: number; day: string; at: number } | null>(
    null,
  );
  const selecting = useRef(false);
  const today = dayKey(now);
  // All-day events stay pinned under the day headers while the hours scroll, as on the iPhone.
  const header = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  useLayoutEffect(() => {
    const element = header.current;
    if (!element) return setHeaderHeight(0);
    const measure = () => setHeaderHeight(element.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [showDayHeader]);

  // Open at 08:00 (or just before now, if today is visible) and keep the position after.
  const scrolled = useRef(false);
  useLayoutEffect(() => {
    if (!scroller.current || scrolled.current) return;
    scrolled.current = true;
    const hour = focus ? focus.hour : days.includes(today) ? Math.max(now.getHours() - 1, 0) : 8;
    // A little short of the hour, so its label is not cut off at the top edge.
    scroller.current.scrollTop = Math.max(0, Math.min(hour, 16) * hourHeight - 12);
  }, [days, now, today, focus]);
  const focusKey = useRef(focus?.key);
  useEffect(() => {
    if (!focus || focusKey.current === focus.key) return;
    focusKey.current = focus.key;
    scroller.current?.scrollTo({
      top: Math.max(0, Math.min(focus.hour, 16) * hourHeight - 12),
      behavior: reduced ? "auto" : "smooth",
    });
  }, [focus, reduced]);

  // While a touch selection is active, the page must not scroll under the finger.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const block = (event: TouchEvent) => {
      if (selecting.current) event.preventDefault();
    };
    element.addEventListener("touchmove", block, { passive: false });
    return () => element.removeEventListener("touchmove", block);
  }, []);

  const finish = () => {
    if (!selection) return;
    const from = Math.min(selection.anchor, selection.current);
    const to = Math.max(selection.anchor, selection.current) + snap;
    // A held tap without dragging gives a one-hour event, as on the iPhone.
    const end = selection.hourOnTap && to - from <= snap ? from + 4 * snap : to;
    selecting.current = false;
    setSelection(null);
    onCreate({ startsAt: new Date(from), endsAt: new Date(end) });
  };

  const allDay = items.filter(
    (item) =>
      item.allDay ||
      new Date(item.endsAt).getTime() - new Date(item.startsAt).getTime() >= 86_400_000,
  );
  const timed = items.filter((item) => !allDay.includes(item));
  const columns = `3.25rem repeat(${days.length}, minmax(${days.length > 1 ? "5.5rem" : "0"}, 1fr))`;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background lg:rounded-2xl lg:bg-card lg:shadow-soft">
      {busy && (
        <div className="absolute inset-x-0 top-0 z-30 h-0.5 overflow-hidden bg-accent">
          <div
            aria-hidden
            className="h-full w-1/3 bg-primary motion-safe:animate-[calendar-progress_1s_ease-in-out_infinite]"
          />
        </div>
      )}
      <div
        ref={scroller}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the timeline scrolls by keyboard
        tabIndex={0}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="region"
        aria-label="時間表，可捲動；按住空白處並拖曳可新增"
        className="min-h-0 flex-1 overflow-auto overscroll-contain outline-none"
      >
        <div className="grid min-w-full" style={{ gridTemplateColumns: columns }}>
          {/* Day headers */}
          {showDayHeader && (
            <div ref={header} className="sticky top-0 left-0 z-20 bg-background lg:bg-card" />
          )}
          {showDayHeader &&
            days.map((day) => {
              const isToday = day === today;
              const date = dayStart(day);
              return (
                <div
                  key={day}
                  className="sticky top-0 z-10 flex flex-col items-center justify-center bg-background/95 py-2 lg:bg-card/95 backdrop-blur"
                >
                  <span
                    className={cn(
                      "text-[11px]",
                      isToday ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {new Intl.DateTimeFormat("zh-TW", { weekday: "short" }).format(date)}
                  </span>
                  <strong
                    className={cn(
                      "mt-0.5 grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-sm tabular-nums",
                      isToday && "bg-primary text-primary-foreground",
                    )}
                  >
                    {date.getDate()}
                  </strong>
                </div>
              );
            })}
          {/* All-day row */}
          {allDay.length > 0 && (
            <>
              <div
                className="sticky left-0 z-20 flex items-center justify-end bg-background pr-2 text-[10.5px] text-muted-foreground lg:bg-card"
                style={{ top: Math.max(headerHeight - 1, 0) }}
              >
                全天
              </div>
              {days.map((day) => {
                const start = dayStart(day).getTime();
                const end = dayStart(addDays(day, 1)).getTime();
                const here = allDay.filter(
                  (item) =>
                    new Date(item.startsAt).getTime() < end &&
                    new Date(item.endsAt).getTime() > start,
                );
                return (
                  <div
                    key={day}
                    className="sticky z-10 grid min-h-8 content-start gap-0.5 bg-background p-0.5 shadow-[0_1px_0_var(--border)] lg:bg-card"
                    style={{ top: Math.max(headerHeight - 1, 0) }}
                  >
                    {here.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        disabled={item.readOnly}
                        onClick={() => onOpen(item.key)}
                        className={cn(
                          "truncate rounded-md px-1.5 py-0.5 text-left text-[11.5px] font-medium",
                          tone(item),
                        )}
                      >
                        {item.title}
                      </button>
                    ))}
                  </div>
                );
              })}
            </>
          )}
          {/* Hours */}
          <div className="sticky left-0 z-10 bg-background lg:bg-card">
            {Array.from({ length: 24 }, (_, hour) => (
              <span
                key={hour}
                className="block pr-2 text-right font-mono text-[10.5px] text-muted-foreground"
                style={{ height: hourHeight }}
              >
                <span className="relative -top-1.5">
                  {hour === 0 ? "" : `${String(hour).padStart(2, "0")}:00`}
                </span>
              </span>
            ))}
          </div>
          {days.map((day) => {
            const placed = layoutDay(timed, day);
            const start = dayStart(day).getTime();
            const span = dayStart(addDays(day, 1)).getTime() - start;
            const chosen = selection?.day === day ? selection : null;
            return (
              <div
                key={day}
                data-day={day}
                className={cn(
                  "relative border-l border-border/70 select-none",
                  "bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_47px,color-mix(in_oklab,var(--border)_80%,transparent)_47px,color-mix(in_oklab,var(--border)_80%,transparent)_48px)]",
                )}
                style={{ height: hourHeight * 24 }}
                onDoubleClick={(event) => {
                  if (event.target !== event.currentTarget) return;
                  const at = minutesAt(event as unknown as PointerEvent<HTMLElement>, day);
                  onCreate({ startsAt: new Date(at), endsAt: new Date(at + 3_600_000) });
                }}
                onPointerDown={(event) => {
                  if (event.target !== event.currentTarget || event.button !== 0) return;
                  const at = minutesAt(event, day);
                  if (event.pointerType === "mouse") {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    selecting.current = true;
                    setSelection({ day, anchor: at, current: at, hourOnTap: false });
                    return;
                  }
                  const element = event.currentTarget;
                  const pointerId = event.pointerId;
                  hold.current = {
                    x: event.clientX,
                    y: event.clientY,
                    day,
                    at,
                    timer: window.setTimeout(() => {
                      if (!hold.current) return;
                      selecting.current = true;
                      navigator.vibrate?.(8);
                      try {
                        element.setPointerCapture(pointerId);
                      } catch {
                        // The pointer may already be gone.
                      }
                      setSelection({ day, anchor: at, current: at, hourOnTap: true });
                    }, 320),
                  };
                }}
                onPointerMove={(event) => {
                  if (hold.current && !selecting.current) {
                    const moved = Math.hypot(
                      event.clientX - hold.current.x,
                      event.clientY - hold.current.y,
                    );
                    // Moving before the hold completes means the finger is scrolling.
                    if (moved > 8) {
                      window.clearTimeout(hold.current.timer);
                      hold.current = null;
                    }
                    return;
                  }
                  if (selecting.current && chosen)
                    setSelection({ ...chosen, current: minutesAt(event, day), hourOnTap: false });
                }}
                onPointerUp={() => {
                  if (hold.current) window.clearTimeout(hold.current.timer);
                  hold.current = null;
                  if (selecting.current) finish();
                }}
                onPointerCancel={() => {
                  if (hold.current) window.clearTimeout(hold.current.timer);
                  hold.current = null;
                  selecting.current = false;
                  setSelection(null);
                }}
              >
                {shade.map((range, index) => {
                  const from = Math.max(new Date(range.startsAt).getTime(), start);
                  const to = Math.min(new Date(range.endsAt).getTime(), start + span);
                  if (to <= from) return null;
                  return (
                    <div
                      key={`shade:${index}`}
                      aria-hidden={!range.label}
                      className={cn(
                        "pointer-events-none absolute inset-x-0 z-[1]",
                        range.label
                          ? "bg-warning-soft/70"
                          : "bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--muted-foreground)_12%,transparent)_0_4px,transparent_4px_9px)]",
                      )}
                      style={{
                        top: `${((from - start) / span) * 100}%`,
                        height: `${((to - from) / span) * 100}%`,
                      }}
                    >
                      {range.label && (
                        // Stays in view while a whole day off scrolls by.
                        <span className="sticky top-16 block truncate px-1.5 py-1 text-[11px] font-medium text-warning">
                          {range.label}
                        </span>
                      )}
                    </div>
                  );
                })}
                {placed.map(({ item, top, height, column, columns }) => (
                  <motion.button
                    key={item.key}
                    type="button"
                    disabled={item.readOnly}
                    layout={!reduced}
                    initial={reduced ? false : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: "spring", stiffness: 500, damping: 40 }}
                    onClick={() => onOpen(item.key)}
                    style={{
                      top: `${top * 100}%`,
                      height: `${height * 100}%`,
                      left: `calc(${(column / columns) * 100}% + 2px)`,
                      width: `calc(${100 / columns}% - 4px)`,
                    }}
                    aria-label={`${item.title}，${timeLabel(item.startsAt)} 至 ${timeLabel(item.endsAt)}`}
                    className={cn(
                      "absolute z-[5] overflow-hidden rounded-lg px-1.5 py-1 text-left text-[11.5px] leading-tight hover:z-10 focus-visible:z-10 disabled:cursor-default",
                      item.tone === "draft" && "z-[7]",
                      tone(item),
                    )}
                  >
                    <strong className="block truncate font-semibold">{item.title}</strong>
                    <span className="block truncate opacity-80 tabular-nums">
                      {timeLabel(item.startsAt)}
                      {item.location ? ` · ${item.location}` : ""}
                    </span>
                  </motion.button>
                ))}
                {chosen && (
                  <motion.div
                    aria-hidden
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="pointer-events-none absolute inset-x-1 z-20 rounded-lg border-2 border-primary bg-primary/15 px-1.5 py-1 text-[11px] font-semibold text-primary tabular-nums"
                    style={{
                      top: `${((Math.min(chosen.anchor, chosen.current) - start) / span) * 100}%`,
                      height: `${((Math.abs(chosen.current - chosen.anchor) + snap) / span) * 100}%`,
                    }}
                  >
                    {timeLabel(new Date(Math.min(chosen.anchor, chosen.current)))}–
                    {timeLabel(new Date(Math.max(chosen.anchor, chosen.current) + snap))}
                  </motion.div>
                )}
                {day === today && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-[6] h-px bg-destructive"
                    style={{ top: `${((now.getTime() - start) / span) * 100}%` }}
                  >
                    <span className="absolute -top-[3px] -left-1 size-[7px] rounded-full bg-destructive" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function tone({ tone: kind, category }: GridItem) {
  if (kind === "booking" && category) return cn(categoryFill[category], "shadow-soft");
  if (kind === "tentative" && category)
    return cn(
      categoryStripes[category],
      "bg-card bg-[repeating-linear-gradient(135deg,var(--stripe)_0_6px,transparent_6px_10px)] text-foreground shadow-soft",
    );
  return {
    booking: "bg-primary text-primary-foreground shadow-soft",
    busy: "bg-accent text-accent-foreground shadow-soft",
    free: "bg-card text-foreground ring-1 ring-inset ring-border",
    tentative:
      "bg-[repeating-linear-gradient(135deg,var(--warning-soft)_0_6px,transparent_6px_10px)] text-foreground ring-1 ring-inset ring-warning/60",
    other: "bg-muted text-foreground ring-1 ring-inset ring-border",
    private: "bg-foreground/85 text-background",
    draft: "bg-primary/15 text-primary ring-2 ring-inset ring-primary shadow-soft",
  }[kind];
}
