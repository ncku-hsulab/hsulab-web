import { addDays, localParts, zonedInstant, type LocalDate } from "./zoned-time";

export type TimeRange = { startsAt: Date; endsAt: Date };

export type BookingPolicy = {
  accepting: boolean;
  timeZone: string;
  durations: number[];
  bufferMinutes: number;
  minNoticeMinutes: number;
  maxDaysAhead: number;
};

export const defaultBookingPolicy: BookingPolicy = {
  accepting: true,
  timeZone: "Asia/Taipei",
  durations: [30, 60],
  bufferMinutes: 0,
  minNoticeMinutes: 60,
  maxDaysAhead: 60,
};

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
 * When others may book a member inside `window`.
 * - Paused (`accepting: false`) → nothing.
 * - With weekly hours or extra slots → only those; without either → the whole window
 *   ("預設可約", as before).
 * - Never inside time off, within the notice period, beyond the horizon, or within
 *   `bufferMinutes` of a busy event.
 */
export function bookableRanges(input: {
  window: TimeRange;
  now: Date;
  policy: BookingPolicy;
  rules: readonly WeeklyRule[];
  extras: readonly TimeRange[];
  timeOff: readonly TimeRange[];
  busy: readonly TimeRange[];
}): TimeRange[] {
  const { policy, now } = input;
  if (!policy.accepting) return [];
  const window = {
    startsAt: new Date(
      Math.max(input.window.startsAt.getTime(), now.getTime() + policy.minNoticeMinutes * 60_000),
    ),
    endsAt: new Date(
      Math.min(input.window.endsAt.getTime(), now.getTime() + policy.maxDaysAhead * 86_400_000),
    ),
  };
  if (window.startsAt >= window.endsAt) return [];
  const open =
    input.rules.length || input.extras.length
      ? mergeRanges([
          ...expandWeeklyRules(input.rules, window, policy.timeZone),
          ...input.extras.map((range) => ({
            startsAt: new Date(Math.max(range.startsAt.getTime(), window.startsAt.getTime())),
            endsAt: new Date(Math.min(range.endsAt.getTime(), window.endsAt.getTime())),
          })),
        ])
      : [window];
  const buffer = policy.bufferMinutes * 60_000;
  const blocked = [
    ...input.timeOff,
    ...input.busy.map((range) => ({
      startsAt: new Date(range.startsAt.getTime() - buffer),
      endsAt: new Date(range.endsAt.getTime() + buffer),
    })),
  ];
  return subtractRanges(open, blocked);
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
