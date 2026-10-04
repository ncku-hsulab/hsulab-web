import { cn } from "@/lib/utils";
import {
  formatDate,
  localInput,
  shiftDay,
  timeLabel,
  type WorkspaceCalendarState,
} from "@/features/booking/hooks/use-calendar";

const slotHeight = 24; // px per 30 minutes; the hook scrolls to 08:00 at 8 × 48px.

export function TimeGrid({ state }: { state: WorkspaceCalendarState }) {
  const { calendar, days, today, recipient, recipientId, free, busy, now, loading, timeline } =
    state;
  if (!calendar) return null;
  const nowKey = localInput(now).slice(0, 10);
  return (
    <div
      aria-busy={loading}
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-soft"
    >
      {loading && (
        <div className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden bg-accent">
          <progress aria-label="正在更新行事曆" className="sr-only" />
          <div
            aria-hidden
            className="h-full w-1/3 motion-safe:animate-[calendar-progress_1s_ease-in-out_infinite] bg-primary"
          />
        </div>
      )}
      <div
        ref={timeline}
        // Keyboard users must be able to scroll past disabled/past slots.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="region"
        aria-label="全天時間表，可捲動查看"
        className="min-h-0 flex-1 overflow-auto overscroll-contain focus-visible:outline-offset-[-2px]"
      >
        <div
          className="grid min-w-full"
          style={{
            gridTemplateColumns: `3.25rem repeat(${days.length}, minmax(${days.length > 1 ? "5.5rem" : "0"}, 1fr))`,
          }}
        >
          <div className="sticky top-0 left-0 z-20 border-r border-b border-border bg-card" />
          {days.map((day) => {
            const isToday = localInput(day).slice(0, 10) === today;
            return (
              <div
                key={day.toISOString()}
                className="sticky top-0 z-10 flex flex-col items-center justify-center border-b border-l border-border bg-card/95 py-2 backdrop-blur"
                data-today={isToday}
              >
                <span
                  className={cn("text-[11px]", isToday ? "text-primary" : "text-muted-foreground")}
                >
                  {new Intl.DateTimeFormat("zh-TW", { weekday: "short" }).format(day)}
                </span>
                <strong
                  className={cn(
                    "mt-0.5 grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-sm tabular-nums",
                    isToday && "bg-primary text-primary-foreground",
                  )}
                >
                  {day.getMonth() + 1}/{day.getDate()}
                </strong>
              </div>
            );
          })}
          <div className="sticky left-0 z-10 border-r border-border bg-card">
            {Array.from({ length: 24 }, (_, hour) => (
              <span
                key={hour}
                className="block pr-2 text-right font-mono text-[10.5px] text-muted-foreground"
                style={{ height: slotHeight * 2 }}
              >
                <span className="relative -top-1.5">
                  {hour === 0 ? "" : `${String(hour).padStart(2, "0")}:00`}
                </span>
              </span>
            ))}
          </div>
          {days.map((day) => {
            const next = shiftDay(day, 1);
            const span = next.getTime() - day.getTime();
            const intervals = Math.round(span / 1_800_000);
            const events = !recipientId
              ? calendar.events.filter(
                  (event) => new Date(event.startsAt) < next && new Date(event.endsAt) > day,
                )
              : [];
            const showNow = localInput(day).slice(0, 10) === nowKey;
            return (
              <div
                key={day.toISOString()}
                className="relative border-l border-border"
                style={{ height: slotHeight * 48 }}
              >
                {Array.from({ length: intervals }, (_, index) => {
                  const slotStart = new Date(day.getTime() + index * 1_800_000);
                  const slotEnd = new Date(slotStart.getTime() + 1_800_000);
                  const available = free
                    .map((range) => ({
                      startsAt: new Date(Math.max(range.startsAt.getTime(), slotStart.getTime())),
                      endsAt: new Date(Math.min(range.endsAt.getTime(), slotEnd.getTime())),
                    }))
                    .find((range) => range.endsAt.getTime() - range.startsAt.getTime() >= 900_000);
                  const occupied = (recipient?.busy ?? calendar.events).some(
                    (event) =>
                      new Date(event.startsAt) < slotEnd && new Date(event.endsAt) > slotStart,
                  );
                  return (
                    <button
                      type="button"
                      key={slotStart.toISOString()}
                      style={{ height: `${100 / intervals}%` }}
                      disabled={!available || busy || loading}
                      data-open={Boolean(available)}
                      aria-label={`${formatDate(available?.startsAt ?? slotStart)}，${available ? (recipient ? `預約 ${recipient.displayName}` : "新增私人行程") : occupied ? "忙碌" : "不可選"}`}
                      onClick={() => {
                        if (available)
                          state.openForm(
                            recipient ? "booking" : "personal",
                            available.startsAt,
                            available.endsAt,
                          );
                      }}
                      className={cn(
                        "group/slot relative block w-full text-left text-[10.5px] outline-none",
                        index % 2 === 1
                          ? "border-b border-border"
                          : "border-b border-dashed border-border/60",
                        available
                          ? "cursor-pointer hover:bg-success-soft focus-visible:bg-success-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                          : "cursor-not-allowed bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--border)_55%,transparent)_0_2px,transparent_2px_7px)]",
                        available && recipient && "bg-success-soft/50",
                      )}
                    >
                      <span
                        className={cn(
                          "pointer-events-none absolute inset-x-1.5 top-0.5 truncate",
                          intervals !== 48
                            ? "text-muted-foreground"
                            : "hidden group-hover/slot:block group-focus-visible/slot:block",
                          available ? "text-success" : "text-muted-foreground",
                          occupied && "block",
                        )}
                      >
                        {intervals !== 48 ? `${timeLabel(slotStart)} ` : ""}
                        {occupied
                          ? "忙碌"
                          : available && intervals === 48
                            ? `＋ ${timeLabel(available.startsAt)}`
                            : ""}
                      </span>
                    </button>
                  );
                })}
                {events.map((event) => {
                  const from = Math.max(new Date(event.startsAt).getTime(), day.getTime());
                  const to = Math.min(new Date(event.endsAt).getTime(), next.getTime());
                  const booking = Boolean(event.bookingId);
                  return (
                    <button
                      type="button"
                      key={event.id}
                      style={{
                        top: `${((from - day.getTime()) / span) * 100}%`,
                        height: `${((to - from) / span) * 100}%`,
                      }}
                      onClick={() => {
                        state.setMessage("");
                        state.setEditor(event);
                      }}
                      aria-label={`${event.purpose ?? event.title ?? "私人行程"}，${formatDate(event.startsAt)}，查看詳情`}
                      className={cn(
                        "absolute inset-x-1 z-[5] min-h-6 overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-left text-[11.5px] leading-tight shadow-soft transition-transform hover:z-10 hover:scale-[1.02] motion-reduce:hover:scale-100",
                        booking
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-primary/60 bg-accent text-accent-foreground",
                      )}
                    >
                      <strong className="block truncate font-medium">
                        {event.purpose ?? event.title ?? "私人行程"}
                      </strong>
                      <span className="block truncate opacity-80 tabular-nums">
                        {timeLabel(new Date(event.startsAt))}–{timeLabel(new Date(event.endsAt))}
                      </span>
                    </button>
                  );
                })}
                {showNow && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-[6] h-px bg-destructive"
                    style={{ top: `${((now.getTime() - day.getTime()) / span) * 100}%` }}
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
