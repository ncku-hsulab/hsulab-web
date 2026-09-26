export type TimeRange = { startsAt: Date; endsAt: Date };

// Active explicit windows opt a member into restricted hours. Without them,
// the whole requested window is open; confirmed events always take precedence.
export function bookableRanges(
  window: TimeRange,
  overrides: readonly TimeRange[],
  busy: readonly TimeRange[],
): TimeRange[] {
  return (overrides.length ? overrides : [window]).flatMap((override) =>
    freeBookingRanges(
      {
        startsAt: new Date(Math.max(window.startsAt.getTime(), override.startsAt.getTime())),
        endsAt: new Date(Math.min(window.endsAt.getTime(), override.endsAt.getTime())),
      },
      busy,
    ),
  );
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
