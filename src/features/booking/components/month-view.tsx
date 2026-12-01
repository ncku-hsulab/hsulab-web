import { cn } from "@/lib/utils";
import {
  addDays,
  dayKey,
  dayStart,
  timeLabel,
  weekdayLabels,
  type WeekStart,
} from "@/features/booking/lib/calendar-view";
import { categoryDot } from "./category-tag";
import { tone, type GridItem } from "./time-grid";

/**
 * The weeks of a month. Wide screens list up to three titles per day; phones show coloured
 * dots, like the iPhone month view. Tapping a day opens it. Days of the neighbouring months
 * leave their cells empty (as on the iPhone), and a week wholly outside the month is left out.
 */
export function MonthView({
  days,
  weekStart = 1,
  month,
  items,
  now,
  onPickDay,
  onOpen,
}: {
  days: string[];
  weekStart?: WeekStart;
  /** Any day in the displayed month. */
  month: string;
  items: GridItem[];
  now: Date;
  onPickDay: (day: string) => void;
  onOpen: (key: string) => void;
}) {
  const today = dayKey(now);
  const current = dayStart(month).getMonth();
  const inMonth = (day: string) => dayStart(day).getMonth() === current;
  const shown = days.filter((_, index) => {
    const week = days.slice(index - (index % 7), index - (index % 7) + 7);
    return week.some(inMonth);
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background lg:rounded-2xl lg:bg-card lg:shadow-soft">
      <div className="grid grid-cols-7 px-1 pt-2 pb-1 text-center text-[11px] text-muted-foreground">
        {weekdayLabels(weekStart).map((label) => (
          <span key={label}>
            <span className="max-sm:hidden">週</span>
            {label}
          </span>
        ))}
      </div>
      <div
        className="grid min-h-0 flex-1 grid-cols-7 overflow-y-auto lg:gap-px lg:bg-border/50"
        style={{ gridTemplateRows: `repeat(${shown.length / 7}, minmax(0, 1fr))` }}
      >
        {shown.map((day) => {
          if (!inMonth(day))
            return <div key={day} className="bg-background lg:bg-muted/40" aria-hidden />;
          const start = dayStart(day).getTime();
          const end = dayStart(addDays(day, 1)).getTime();
          const here = items
            .filter(
              (item) =>
                new Date(item.startsAt).getTime() < end && new Date(item.endsAt).getTime() > start,
            )
            .sort(
              (a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAt.localeCompare(b.startsAt),
            );
          const isToday = day === today;
          return (
            <div
              key={day}
              className="flex min-h-16 flex-col gap-0.5 bg-background p-1 text-left sm:min-h-24 lg:bg-card"
            >
              <button
                type="button"
                onClick={() => onPickDay(day)}
                aria-label={`${new Intl.DateTimeFormat("zh-TW", { dateStyle: "full" }).format(dayStart(day))}，${here.length} 個行程`}
                className={cn(
                  "grid size-7 place-items-center self-center rounded-full text-[13px] tabular-nums transition-colors hover:bg-muted sm:self-start",
                  isToday && "bg-primary font-semibold text-primary-foreground hover:bg-primary",
                )}
              >
                {dayStart(day).getDate()}
              </button>
              {/* Phones: dots. */}
              <span className="flex flex-wrap justify-center gap-0.5 sm:hidden" aria-hidden>
                {here.slice(0, 4).map((item) => (
                  <span
                    key={item.key}
                    className={cn(
                      "size-1.5 rounded-full",
                      item.category
                        ? cn(categoryDot[item.category], item.tone === "tentative" && "opacity-50")
                        : item.tone === "booking"
                          ? "bg-primary"
                          : item.tone === "tentative"
                            ? "bg-warning"
                            : "bg-muted-foreground/60",
                    )}
                  />
                ))}
              </span>
              {/* Wide screens: titles. */}
              <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                {here.slice(0, 3).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onOpen(item.key)}
                    className={cn(
                      "truncate rounded-md px-1.5 py-0.5 text-left text-[11px]",
                      tone(item),
                    )}
                  >
                    {!item.allDay && (
                      <span className="mr-1 tabular-nums opacity-75">
                        {timeLabel(item.startsAt)}
                      </span>
                    )}
                    {item.title}
                  </button>
                ))}
                {here.length > 3 && (
                  <button
                    type="button"
                    onClick={() => onPickDay(day)}
                    className="px-1.5 text-left text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    還有 {here.length - 3} 個
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
