// View helpers for the workspace calendar, in the viewer's own time zone (the browser's).
// Days are keyed "YYYY-MM-DD"; weeks start on Monday, as Taiwanese calendars do, unless
// the member chose Sunday (個人設定 › 行事曆偏好).

export type CalendarView = "day" | "week" | "month";
/** 0 = Sunday, 1 = Monday. */
export type WeekStart = 0 | 1;

/** Weekday names in display order. */
export const weekdayLabels = (weekStart: WeekStart = 1) =>
  weekStart === 0
    ? ["日", "一", "二", "三", "四", "五", "六"]
    : ["一", "二", "三", "四", "五", "六", "日"];

export function dayKey(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/** Local midnight of a day key. */
export function dayStart(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year!, month! - 1, day!);
}

export function addDays(key: string, days: number): string {
  const date = dayStart(key);
  date.setDate(date.getDate() + days);
  return dayKey(date);
}

export function addMonths(key: string, months: number): string {
  const date = dayStart(key);
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), last));
  return dayKey(target);
}

export function startOfWeek(key: string, weekStart: WeekStart = 1): string {
  const weekday = (dayStart(key).getDay() - weekStart + 7) % 7;
  return addDays(key, -weekday);
}

/** Six weeks covering the month of `key`, starting on the week start. */
export function monthGrid(key: string, weekStart: WeekStart = 1): string[] {
  const first = dayStart(key);
  first.setDate(1);
  const start = startOfWeek(dayKey(first), weekStart);
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

export function viewDays(view: CalendarView, key: string, weekStart: WeekStart = 1): string[] {
  if (view === "day") return [key];
  if (view === "week")
    return Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(key, weekStart), i));
  return monthGrid(key, weekStart);
}

/** The window to load for a view: whole local days, DST-safe. */
export function viewWindow(view: CalendarView, key: string, weekStart: WeekStart = 1) {
  const days = viewDays(view, key, weekStart);
  return { startsAt: dayStart(days[0]!), endsAt: dayStart(addDays(days.at(-1)!, 1)), days };
}

export function stepDate(view: CalendarView, key: string, direction: 1 | -1): string {
  if (view === "day") return addDays(key, direction);
  if (view === "week") return addDays(key, 7 * direction);
  return addMonths(key, direction);
}

type Timed = { key: string; startsAt: string; endsAt: string };
export type Placed<T> = { item: T; top: number; height: number; column: number; columns: number };

/**
 * Lays out one day's timed events like Apple Calendar: overlapping events share the
 * width in columns; each cluster of overlaps is sized independently. Positions are
 * fractions (0–1) of the day.
 */
export function layoutDay<T extends Timed>(items: readonly T[], key: string): Placed<T>[] {
  const start = dayStart(key).getTime();
  const end = dayStart(addDays(key, 1)).getTime();
  const span = end - start;
  const visible = items
    .map((item) => ({
      item,
      from: Math.max(new Date(item.startsAt).getTime(), start),
      to: Math.min(new Date(item.endsAt).getTime(), end),
    }))
    .filter((entry) => entry.to > entry.from)
    .sort((a, b) => a.from - b.from || b.to - a.to);
  const placed: Placed<T>[] = [];
  let cluster: { entry: (typeof visible)[number]; column: number }[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const columns = Math.max(1, ...cluster.map((member) => member.column + 1));
    for (const { entry, column } of cluster)
      placed.push({
        item: entry.item,
        top: (entry.from - start) / span,
        // At least 20 minutes tall so a short event stays readable and tappable.
        height: Math.max(entry.to - entry.from, 20 * 60_000) / span,
        column,
        columns,
      });
    cluster = [];
  };
  for (const entry of visible) {
    if (entry.from >= clusterEnd) {
      flush();
      clusterEnd = -Infinity;
    }
    const taken = new Set(
      cluster.filter((member) => member.entry.to > entry.from).map((member) => member.column),
    );
    let column = 0;
    while (taken.has(column)) column++;
    cluster.push({ entry, column });
    clusterEnd = Math.max(clusterEnd, entry.to);
  }
  flush();
  return placed;
}

const time = new Intl.DateTimeFormat("zh-TW", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const timeLabel = (value: string | Date) => time.format(new Date(value));

export function dayLabel(key: string, style: "long" | "short" = "long") {
  return new Intl.DateTimeFormat("zh-TW", {
    month: "long",
    day: "numeric",
    weekday: style === "long" ? "long" : "short",
  }).format(dayStart(key));
}

/** "10月6日 週二 09:00–10:00", or a date span for all-day events. */
export function rangeLabel(startsAt: string, endsAt: string, allDay: boolean) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const date = (value: Date) =>
    new Intl.DateTimeFormat("zh-TW", { month: "long", day: "numeric", weekday: "short" }).format(
      value,
    );
  if (allDay) {
    const last = new Date(end.getTime() - 1);
    return dayKey(start) === dayKey(last)
      ? `${date(start)} · 全天`
      : `${date(start)} – ${date(last)} · 全天`;
  }
  return dayKey(start) === dayKey(end)
    ? `${date(start)} ${timeLabel(start)}–${timeLabel(end)}`
    : `${date(start)} ${timeLabel(start)} – ${date(end)} ${timeLabel(end)}`;
}

/**
 * The two lines a details sheet leads with, like a phone calendar: the day(s) on the first,
 * the time and its length on the second.
 */
export function whenLines(startsAt: string, endsAt: string, allDay: boolean) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const date = (value: Date) =>
    new Intl.DateTimeFormat("zh-TW", { month: "long", day: "numeric", weekday: "long" }).format(
      value,
    );
  const last = allDay ? new Date(end.getTime() - 1) : end;
  const sameDay = dayKey(start) === dayKey(last);
  const day = sameDay ? date(start) : `${date(start)} – ${date(last)}`;
  if (allDay) return { day, time: "全天" };
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
  const length =
    minutes < 60
      ? `${minutes} 分鐘`
      : minutes % 60 === 0
        ? `${minutes / 60} 小時`
        : `${Math.floor(minutes / 60)} 小時 ${minutes % 60} 分`;
  return { day, time: `${timeLabel(start)} – ${timeLabel(end)} · ${length}` };
}

export function recurrenceLabel(rule: string | null): string {
  if (!rule) return "永不";
  const fields = Object.fromEntries(rule.split(";").map((part) => part.split("=")));
  const interval = Number(fields.INTERVAL ?? 1);
  const base =
    fields.FREQ === "DAILY"
      ? interval === 1
        ? "每天"
        : `每 ${interval} 天`
      : fields.FREQ === "WEEKLY"
        ? interval === 1
          ? "每週"
          : interval === 2
            ? "每兩週"
            : `每 ${interval} 週`
        : fields.FREQ === "MONTHLY"
          ? interval === 1
            ? "每月"
            : `每 ${interval} 個月`
          : interval === 1
            ? "每年"
            : `每 ${interval} 年`;
  if (fields.COUNT) return `${base}，共 ${fields.COUNT} 次`;
  if (fields.UNTIL) {
    const until = fields.UNTIL as string;
    return `${base}，至 ${Number(until.slice(4, 6))}月${Number(until.slice(6, 8))}日`;
  }
  return base;
}

export function alertLabel(minutes: number, allDay: boolean): string {
  if (allDay)
    return (
      {
        [-540]: "活動當天（上午 9:00）",
        900: "前一天（上午 9:00）",
        2340: "兩天前（上午 9:00）",
        9540: "一週前（上午 9:00）",
      }[minutes] ?? `${minutes} 分鐘前`
    );
  if (minutes === 0) return "活動開始時";
  if (minutes < 60) return `${minutes} 分鐘前`;
  if (minutes < 1440) return `${minutes / 60} 小時前`;
  if (minutes === 10080) return "一週前";
  return `${minutes / 1440} 天前`;
}
