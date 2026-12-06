import { m, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDelayedPending } from "@ncku-hsulab/ui/loading";
import { cn } from "@/lib/utils";
import {
  addDays,
  dayKey,
  dayStart,
  layoutDay,
  timeLabel,
} from "@/features/booking/lib/calendar-view";

import type { BookingCategory } from "@/features/booking/lib/booking-categories";
import { useGridSelection } from "@/features/booking/hooks/use-grid-selection";
import {
  defaultSlotMinutes,
  dragRange,
  tapLength,
  type Range,
} from "@/features/booking/lib/time-selection";
import { categoryFill, categoryStripes } from "./category-tag";
import { SelectionHint, markSelectionLearned } from "./selection-hint";

export type GridItem = {
  key: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  location?: string | null;
  /** "other": someone else's public event; "private": someone's private (busy) time. */
  tone: "booking" | "busy" | "free" | "tentative" | "other" | "private";
  /** A meeting's category colours it, solid or (waiting for an answer) striped. */
  category?: BookingCategory;
  /** Not opened on click (other people's events). */
  readOnly?: boolean;
};

const hourHeight = 48;

/**
 * Day and week timeline. Mouse: drag over empty time to select, or double-click for an hour.
 * Touch: rest the finger (≈0.3 s) on empty time, then drag; a plain swipe still scrolls.
 * A kept selection (while arranging a meeting) can be redrawn from anywhere, resized from its
 * edge handles, and opened with a tap. Selections snap to 15 minutes.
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
  selected,
  selectionLabel = "新行程",
  onOpenSelection,
  hint = false,
  slotMinutes = defaultSlotMinutes,
}: {
  days: string[];
  items: GridItem[];
  now: Date;
  onOpen: (key: string) => void;
  /** Without it the timeline is read-only (someone else's calendar): nothing can be selected. */
  onCreate?: (range: { startsAt: Date; endsAt: Date }) => void;
  busy?: boolean;
  /** Off when a week strip above already names the day. */
  showDayHeader?: boolean;
  /** The hour to open at, and to scroll to whenever the key changes. */
  focus?: { key: string; hour: number };
  /** Hatched background: outside someone's working hours; with a label, their time off. */
  shade?: { startsAt: string | Date; endsAt: string | Date; label?: string }[];
  /** A selection that stays on the grid (with handles) until replaced; taps then select. */
  selected?: { startsAt: Date; endsAt: Date } | null;
  selectionLabel?: string;
  onOpenSelection?: () => void;
  /** Show the one-time "drag to select" hint. */
  hint?: boolean;
  /** The site's booking unit (系統設定); selections snap to it. */
  slotMinutes?: number;
}) {
  const slot = slotMinutes * 60_000;
  const reduced = useReducedMotion();
  // A reload shorter than 300 ms shows nothing; a longer one a line along the grid's top.
  const showBusy = useDelayedPending(Boolean(busy));
  const scroller = useRef<HTMLDivElement>(null);
  const kept: Range | null = selected
    ? { startsAt: selected.startsAt.getTime(), endsAt: selected.endsAt.getTime() }
    : null;
  const [learned, setLearned] = useState(false);
  const gesture = useGridSelection({
    scroller,
    selected: kept,
    tapToSelect: selected !== undefined,
    slot,
    onSelect: (range) => {
      markSelectionLearned();
      setLearned(true);
      onCreate?.({ startsAt: new Date(range.startsAt), endsAt: new Date(range.endsAt) });
    },
    onOpenSelection: () => onOpenSelection?.(),
  });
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

  const allDay = items.filter(
    (item) =>
      item.allDay ||
      new Date(item.endsAt).getTime() - new Date(item.startsAt).getTime() >= 86_400_000,
  );
  const timed = items.filter((item) => !allDay.includes(item));
  const columns = `3.25rem repeat(${days.length}, minmax(${days.length > 1 ? "5.5rem" : "0"}, 1fr))`;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background lg:rounded-2xl lg:bg-card lg:shadow-soft">
      {showBusy && (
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
        aria-label={
          onCreate ? "時間表，可捲動；拖曳空白處選取時段，觸控請先按住再拖曳" : "時間表，可捲動"
        }
        data-tour="calendar-grid"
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
            const dragging = gesture.drag?.day === day ? gesture.drag : null;
            // A press inside the kept selection that has not moved yet leaves it as it is.
            const holding = gesture.drag?.inside && gesture.drag.drag.tap;
            const drawn =
              dragging && !holding
                ? dragRange(
                    dragging.drag,
                    start + span,
                    slot,
                    // A mouse shows the slot it pressed; a finger that held gets the hour.
                    dragging.pointer === "mouse" ? slot : tapLength,
                  )
                : null;
            const keptHere =
              kept &&
              (!gesture.drag || holding) &&
              kept.startsAt < start + span &&
              kept.endsAt > start
                ? kept
                : null;
            const shown = drawn ?? keptHere;
            const pressing = gesture.pressing?.day === day ? gesture.pressing.at : null;
            const position = (from: number, to: number) => ({
              top: `${((Math.max(from, start) - start) / span) * 100}%`,
              height: `${((Math.min(to, start + span) - Math.max(from, start)) / span) * 100}%`,
            });
            return (
              <div
                key={day}
                data-day={day}
                className={cn(
                  "relative border-l border-border/70 select-none [-webkit-touch-callout:none]",
                  "bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_47px,color-mix(in_oklab,var(--border)_80%,transparent)_47px,color-mix(in_oklab,var(--border)_80%,transparent)_48px)]",
                )}
                style={{ height: hourHeight * 24 }}
                {...(onCreate ? gesture.column(day) : {})}
                onDoubleClick={(event) => {
                  if (!onCreate || event.target !== event.currentTarget) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  const ratio = Math.min(
                    Math.max((event.clientY - rect.top) / rect.height, 0),
                    0.9999,
                  );
                  const at = Math.floor((start + ratio * span) / slot) * slot;
                  onCreate({
                    startsAt: new Date(at),
                    endsAt: new Date(Math.min(at + tapLength, start + span)),
                  });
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
                  <m.button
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
                      // Read-only blocks let a drag start on top of them.
                      "absolute z-[5] overflow-hidden rounded-lg px-1.5 py-1 text-left text-[11.5px] leading-tight hover:z-10 focus-visible:z-10 disabled:pointer-events-none",
                      tone(item),
                    )}
                  >
                    <strong className="block truncate font-semibold">{item.title}</strong>
                    <span className="block truncate opacity-80 tabular-nums">
                      {timeLabel(item.startsAt)}
                      {item.location ? ` · ${item.location}` : ""}
                    </span>
                  </m.button>
                ))}
                {pressing !== null && (
                  // The finger is resting: the hour it will select fades in until the hold lands.
                  <m.div
                    aria-hidden
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: reduced ? 0 : 0.25, delay: 0.06 }}
                    className="pointer-events-none absolute inset-x-1 z-20 rounded-lg bg-primary/10"
                    style={position(
                      Math.floor(pressing / slot) * slot,
                      Math.floor(pressing / slot) * slot + tapLength,
                    )}
                  />
                )}
                {shown && (
                  <button
                    type="button"
                    data-selection=""
                    tabIndex={keptHere && onOpenSelection ? 0 : -1}
                    aria-hidden={!keptHere}
                    aria-label={`${selectionLabel}，${timeLabel(new Date(shown.startsAt))} 至 ${timeLabel(new Date(shown.endsAt))}`}
                    onClick={() => onOpenSelection?.()}
                    // Presses go through to the day, so a new drag can start inside it.
                    className="pointer-events-none absolute inset-x-1 z-20 rounded-lg bg-primary/15 px-1.5 py-1 text-left text-[11px] leading-tight font-semibold text-primary tabular-nums ring-2 ring-primary ring-inset shadow-soft focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring"
                    style={position(shown.startsAt, shown.endsAt)}
                  >
                    {dragging?.pointer === "touch" && !reduced && (
                      // Lands like a tap on glass when the hold is recognised.
                      <m.span
                        key={dragging.drag.anchor}
                        aria-hidden
                        initial={{ opacity: 0.55, scale: 1 }}
                        animate={{ opacity: 0, scale: 1.06 }}
                        transition={{ duration: 0.35, ease: "easeOut" }}
                        className="absolute inset-0 rounded-lg ring-4 ring-primary/50"
                      />
                    )}
                    <span className="block truncate">
                      {timeLabel(new Date(shown.startsAt))}–{timeLabel(new Date(shown.endsAt))}
                    </span>
                    {shown.endsAt - shown.startsAt >= 45 * 60_000 && (
                      <span className="block truncate font-normal opacity-80">
                        {selectionLabel}
                      </span>
                    )}
                    {selected !== undefined && (
                      <>
                        <span
                          aria-hidden
                          className="pointer-events-auto absolute -top-4 right-1 grid size-8 cursor-ns-resize touch-none place-items-center"
                          {...gesture.handle("start", day)}
                        >
                          <span className="size-2.5 rounded-full bg-card ring-2 ring-primary" />
                        </span>
                        <span
                          aria-hidden
                          className="pointer-events-auto absolute -bottom-4 left-1 grid size-8 cursor-ns-resize touch-none place-items-center"
                          {...gesture.handle("end", day)}
                        >
                          <span className="size-2.5 rounded-full bg-card ring-2 ring-primary" />
                        </span>
                      </>
                    )}
                  </button>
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
      {hint && <SelectionHint learned={learned} />}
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
  }[kind];
}
