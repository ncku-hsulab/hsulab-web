import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import {
  addDays,
  dayKey,
  dayStart,
  startOfWeek,
  weekdayLabels,
  type WeekStart,
} from "@/features/booking/lib/calendar-view";

/**
 * The day view's week, like the iPhone: seven dates, the chosen one filled, today in the
 * accent. Tapping a date opens it; the strip slides when the week changes.
 */
export function WeekStrip({
  date,
  weekStart = 1,
  now,
  direction,
  onPick,
}: {
  date: string;
  weekStart?: WeekStart;
  now: Date;
  direction: 1 | -1;
  onPick: (day: string) => void;
}) {
  const reduced = useReducedMotion();
  const monday = startOfWeek(date, weekStart);
  const weekdays = weekdayLabels(weekStart);
  const today = dayKey(now);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const long = new Intl.DateTimeFormat("zh-TW", { dateStyle: "full" });

  return (
    <div className="relative shrink-0 overflow-hidden px-2 pb-1 lg:px-6">
      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.div
          key={monday}
          initial={reduced ? false : { opacity: 0, x: direction * 48 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, x: -direction * 48 }}
          transition={{ type: "spring", stiffness: 420, damping: 40 }}
          className="grid grid-cols-7"
        >
          {days.map((day, index) => {
            const selected = day === date;
            const isToday = day === today;
            return (
              <button
                key={day}
                type="button"
                onClick={() => onPick(day)}
                aria-pressed={selected}
                aria-label={`${long.format(dayStart(day))}${isToday ? "（今天）" : ""}`}
                className="group flex flex-col items-center gap-1 rounded-xl py-1.5"
              >
                <span
                  className={cn(
                    "text-[11px]",
                    index >= 5 ? "text-muted-foreground/70" : "text-muted-foreground",
                  )}
                >
                  {weekdays[index]}
                </span>
                <span className="relative grid size-9 place-items-center text-[16px] tabular-nums">
                  {selected && (
                    <motion.span
                      layoutId="week-strip-selected"
                      transition={
                        reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 38 }
                      }
                      className={cn(
                        "absolute inset-0 rounded-full",
                        isToday ? "bg-primary" : "bg-foreground",
                      )}
                    />
                  )}
                  <span
                    className={cn(
                      "relative rounded-full transition-colors",
                      selected
                        ? "font-semibold text-background"
                        : isToday
                          ? "font-semibold text-primary"
                          : "group-hover:text-foreground",
                    )}
                  >
                    {dayStart(day).getDate()}
                  </span>
                </span>
              </button>
            );
          })}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
