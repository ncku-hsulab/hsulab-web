/**
 * When a delivery is tried again, and when quiet hours end. Pure, so the worker's timing
 * rules are tested without a database.
 */

/** Minutes to wait after the 1st, 2nd, 3rd and later failures. */
export const backoffMinutes = [1, 5, 30, 120] as const;
/** A message older than this is not sent at all: late news is worse than none. */
export const giveUpAfterMs = 24 * 3_600_000;

/**
 * The next attempt after `attempts` failures, or null when that would be more than a day
 * after the notification was created (the delivery is given up).
 */
export function nextAttempt(attempts: number, createdAt: Date, now: Date): Date | null {
  const minutes = backoffMinutes[Math.min(Math.max(attempts, 1), backoffMinutes.length) - 1]!;
  const at = new Date(now.getTime() + minutes * 60_000);
  return at.getTime() - createdAt.getTime() > giveUpAfterMs ? null : at;
}

export const isStale = (createdAt: Date, now: Date) =>
  now.getTime() - createdAt.getTime() > giveUpAfterMs;

export type QuietHours = { start: number; end: number; timeZone: string };

/** Minutes after local midnight in `timeZone`, and the local date's parts. */
function localClock(at: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(at)
      .map((part) => [part.type, Number(part.value)]),
  ) as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
  return { minutes: parts.hour * 60 + parts.minute, seconds: parts.second };
}

/**
 * While `at` falls inside quiet hours, the moment they end (deliveries wait until then);
 * otherwise null. A start after the end spans midnight (22:00–07:00).
 */
export function quietUntil(at: Date, quiet: QuietHours | null): Date | null {
  if (!quiet || quiet.start === quiet.end) return null;
  let clock: { minutes: number; seconds: number };
  try {
    clock = localClock(at, quiet.timeZone);
  } catch {
    return null;
  }
  const { start, end } = quiet;
  const now = clock.minutes;
  const inside = start < end ? now >= start && now < end : now >= start || now < end;
  if (!inside) return null;
  const wait = (end - now + 1440) % 1440;
  // Whole minutes from the current local minute; DST shifts at most move it by an hour.
  return new Date(at.getTime() + wait * 60_000 - clock.seconds * 1000 - at.getMilliseconds());
}
