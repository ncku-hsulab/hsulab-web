import { addDays, localParts, zonedInstant, type LocalDate } from "./zoned-time";

export type TimeRange = { startsAt: Date; endsAt: Date };

/** Whether a member takes bookings, and the time zone of their working hours. */
export type BookingPolicy = { accepting: boolean; timeZone: string };

export const defaultBookingPolicy: BookingPolicy = { accepting: true, timeZone: "Asia/Taipei" };

export type WeeklyRule = { weekday: number; startMinute: number; endMinute: number };

/** Sorted, non-overlapping union of ranges. */
export function mergeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  const sorted = [...ranges]
    .filter((range) => range.startsAt < range.endsAt)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const merged: TimeRange[] = [];
  for (const range of sorted) {
    const last = merged.at(-1);
    if (last && range.startsAt <= last.endsAt) {
      if (range.endsAt > last.endsAt) last.endsAt = range.endsAt;
    } else merged.push({ startsAt: range.startsAt, endsAt: range.endsAt });
  }
  return merged;
}

/** The parts of `ranges` not covered by `remove`. */
export function subtractRanges(
  ranges: readonly TimeRange[],
  remove: readonly TimeRange[],
): TimeRange[] {
  return mergeRanges(ranges).flatMap((range) => freeBookingRanges(range, remove));
}

export function freeBookingRanges(window: TimeRange, busy: readonly TimeRange[]): TimeRange[] {
  const end = window.endsAt.getTime();
  let cursor = window.startsAt.getTime();
  if (cursor >= end) return [];
  const free: TimeRange[] = [];
  for (const event of [...busy].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) {
    const startsAt = event.startsAt.getTime();
    const endsAt = event.endsAt.getTime();
    if (endsAt <= cursor) continue;
    if (startsAt >= end) break;
    if (startsAt > cursor)
      free.push({ startsAt: new Date(cursor), endsAt: new Date(Math.min(startsAt, end)) });
    cursor = Math.max(cursor, endsAt);
    if (cursor >= end) break;
  }
  if (cursor < end) free.push({ startsAt: new Date(cursor), endsAt: new Date(end) });
  return free;
}

/** Weekly hours as concrete ranges inside the window, in the member's time zone. */
export function expandWeeklyRules(
  rules: readonly WeeklyRule[],
  window: TimeRange,
  timeZone: string,
): TimeRange[] {
  if (!rules.length || window.startsAt >= window.endsAt) return [];
  const startLocal = localParts(window.startsAt, timeZone);
  // One extra day either side covers ranges that cross midnight in UTC.
  let day: LocalDate = addDays(
    { year: startLocal.year, month: startLocal.month, day: startLocal.day },
    -1,
  );
  const ranges: TimeRange[] = [];
  for (let step = 0; step < 400; step++, day = addDays(day, 1)) {
    const dayStart = zonedInstant(day, 0, timeZone);
    if (dayStart >= window.endsAt) break;
    const weekday = new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay();
    for (const rule of rules) {
      if (rule.weekday !== weekday) continue;
      const startsAt = zonedInstant(day, rule.startMinute, timeZone);
      const endsAt =
        rule.endMinute >= 1440
          ? zonedInstant(addDays(day, 1), 0, timeZone)
          : zonedInstant(day, rule.endMinute, timeZone);
      ranges.push({
        startsAt: new Date(Math.max(startsAt.getTime(), window.startsAt.getTime())),
        endsAt: new Date(Math.min(endsAt.getTime(), window.endsAt.getTime())),
      });
    }
  }
  return mergeRanges(ranges);
}

/**
 * A member's working time inside `window`, shown to people arranging a meeting as a hint
 * (any free time may still be requested). Paused → nothing; with weekly hours → those;
 * without → the whole window. Never inside time off or busy time.
 */
export function bookableRanges(input: {
  window: TimeRange;
  policy: BookingPolicy;
  rules: readonly WeeklyRule[];
  timeOff: readonly TimeRange[];
  busy: readonly TimeRange[];
}): TimeRange[] {
  const { policy, window } = input;
  if (!policy.accepting || window.startsAt >= window.endsAt) return [];
  const open = input.rules.length
    ? expandWeeklyRules(input.rules, window, policy.timeZone)
    : [window];
  return subtractRanges(open, [...input.timeOff, ...input.busy]);
}

/** Whether [startsAt, endsAt) fits entirely inside one of the ranges. */
export function fitsWithin(ranges: readonly TimeRange[], slot: TimeRange): boolean {
  return ranges.some((range) => range.startsAt <= slot.startsAt && range.endsAt >= slot.endsAt);
}

/** Times everyone is free: the intersection of several members' ranges. */
export function intersectRanges(groups: readonly (readonly TimeRange[])[]): TimeRange[] {
  if (!groups.length) return [];
  return groups.slice(1).reduce<TimeRange[]>(
    (common, ranges) =>
      common.flatMap((a) =>
        ranges
          .map((b) => ({
            startsAt: new Date(Math.max(a.startsAt.getTime(), b.startsAt.getTime())),
            endsAt: new Date(Math.min(a.endsAt.getTime(), b.endsAt.getTime())),
          }))
          .filter((range) => range.startsAt < range.endsAt),
      ),
    mergeRanges(groups[0]!),
  );
}

/** Working time assumed for suggestions when a member has set none: weekdays 09:00–18:00. */
export const defaultWorkingHours: WeeklyRule[] = [1, 2, 3, 4, 5].map((weekday) => ({
  weekday,
  startMinute: 540,
  endMinute: 1080,
}));

/**
 * The soonest times everyone is free, at most one per free stretch so the choices differ
 * (not 09:00, 09:30, 10:00). Starts fall on the booking unit (`stepMinutes`).
 */
export function suggestSlots(
  groups: readonly (readonly TimeRange[])[],
  {
    from,
    minutes,
    count,
    stepMinutes = 30,
  }: { from: Date; minutes: number; count: number; stepMinutes?: number },
): TimeRange[] {
  const step = stepMinutes * 60_000;
  const length = minutes * 60_000;
  return mergeRanges(intersectRanges(groups))
    .flatMap((range) => {
      const start = Math.ceil(Math.max(range.startsAt.getTime(), from.getTime()) / step) * step;
      return start + length <= range.endsAt.getTime()
        ? [{ startsAt: new Date(start), endsAt: new Date(start + length) }]
        : [];
    })
    .slice(0, count);
}
