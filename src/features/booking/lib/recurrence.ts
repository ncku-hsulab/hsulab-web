import { addDays, daysBetween, localParts, zonedInstant, type LocalDate } from "./zoned-time";

/**
 * The RRULE subset Apple Calendar's simple repeat menu produces: FREQ with an optional
 * INTERVAL and either UNTIL or COUNT. Occurrences keep the first event's local time
 * (and weekday / day of month), so a 09:00 meeting stays at 09:00 across DST.
 */
export type Frequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type Recurrence = { freq: Frequency; interval: number; until?: Date; count?: number };

const frequencies: readonly Frequency[] = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];

function icsUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

export function formatRecurrence(rule: Recurrence): string {
  return [
    `FREQ=${rule.freq}`,
    ...(rule.interval > 1 ? [`INTERVAL=${rule.interval}`] : []),
    ...(rule.until ? [`UNTIL=${icsUtc(rule.until)}`] : []),
    ...(rule.count ? [`COUNT=${rule.count}`] : []),
  ].join(";");
}

/** Strict parse: anything outside the supported subset is rejected, never guessed. */
export function parseRecurrence(value: string): Recurrence | null {
  const fields = new Map<string, string>();
  for (const part of value.split(";")) {
    const [key, item, extra] = part.split("=");
    if (!key || !item || extra !== undefined || fields.has(key)) return null;
    fields.set(key, item);
  }
  const freq = fields.get("FREQ") as Frequency | undefined;
  if (!freq || !frequencies.includes(freq)) return null;
  for (const key of fields.keys())
    if (!["FREQ", "INTERVAL", "UNTIL", "COUNT"].includes(key)) return null;
  const interval = fields.has("INTERVAL") ? Number(fields.get("INTERVAL")) : 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > 52) return null;
  const rule: Recurrence = { freq, interval };
  const until = fields.get("UNTIL");
  const count = fields.get("COUNT");
  if (until && count) return null;
  if (until) {
    const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(until);
    if (!match) return null;
    const [, y, mo, d, h, mi, s] = match.map(Number);
    rule.until = new Date(Date.UTC(y!, mo! - 1, d!, h!, mi!, s!));
    if (!Number.isFinite(rule.until.getTime())) return null;
  }
  if (count) {
    const value = Number(count);
    if (!Number.isInteger(value) || value < 1 || value > 1000) return null;
    rule.count = value;
  }
  return rule;
}

export type Occurrence = { startsAt: Date; endsAt: Date };
type Series = {
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  recurrence: string | null;
  exdates?: readonly Date[];
};

function nthDate(first: LocalDate, rule: Recurrence, index: number): LocalDate | null {
  const step = index * rule.interval;
  if (rule.freq === "DAILY") return addDays(first, step);
  if (rule.freq === "WEEKLY") return addDays(first, step * 7);
  const months = rule.freq === "MONTHLY" ? step : step * 12;
  const total = first.month - 1 + months;
  const year = first.year + Math.floor(total / 12);
  const month = (total % 12) + 1;
  // RFC 5545: a day that a month lacks (31st, 29 Feb) is skipped, not moved.
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return first.day > last ? null : { year, month, day: first.day };
}

/**
 * First series index whose occurrence can still end after `from`: a lower bound, so the
 * walk below starts near the window instead of at the first occurrence. COUNT rules whose
 * frequency can skip dates (31st, 29 Feb) start at 0 so the emitted count stays exact.
 */
function firstIndexNear(
  first: LocalDate,
  spanDays: number,
  rule: Recurrence,
  from: Date,
  timeZone: string,
) {
  if (rule.count && (rule.freq === "MONTHLY" || rule.freq === "YEARLY")) return 0;
  // Two spare days cover the zone offset and DST shifts of the local start time.
  const target = addDays(localDateOf(from, timeZone), -spanDays - 2);
  const days = daysBetween(first, target);
  if (days <= 0) return 0;
  const months = (target.year - first.year) * 12 + target.month - first.month;
  const steps =
    rule.freq === "DAILY"
      ? days
      : rule.freq === "WEEKLY"
        ? days / 7
        : rule.freq === "MONTHLY"
          ? months - 1
          : (months - 12) / 12;
  return Math.max(0, Math.floor(steps / rule.interval));
}

function localDateOf(instant: Date, timeZone: string): LocalDate {
  const parts = localParts(instant, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

/**
 * Occurrences overlapping [from, to), excluding deleted ones. A single event yields
 * itself. Bounded: at most `limit` results and 20 000 steps, counted from the first
 * occurrence that can reach the window.
 */
export function occurrences(series: Series, from: Date, to: Date, limit = 1000): Occurrence[] {
  const rule = series.recurrence ? parseRecurrence(series.recurrence) : null;
  if (!rule) {
    return series.startsAt < to && series.endsAt > from
      ? [{ startsAt: series.startsAt, endsAt: series.endsAt }]
      : [];
  }
  const start = localParts(series.startsAt, series.timeZone);
  const end = localParts(series.endsAt, series.timeZone);
  const first: LocalDate = { year: start.year, month: start.month, day: start.day };
  const spanDays = daysBetween(first, end);
  const excluded = new Set((series.exdates ?? []).map((date) => date.getTime()));
  const found: Occurrence[] = [];
  const skipped = firstIndexNear(first, spanDays, rule, from, series.timeZone);
  // `emitted` only matters for COUNT, which skips ahead only when every index is emitted.
  for (let index = skipped, emitted = skipped; index < skipped + 20_000; index++) {
    const date = nthDate(first, rule, index);
    if (!date) continue;
    const startsAt = zonedInstant(date, start.minutes, series.timeZone);
    if (rule.until && startsAt > rule.until) break;
    if (rule.count && emitted >= rule.count) break;
    emitted++;
    if (startsAt >= to) break;
    const endsAt = zonedInstant(addDays(date, spanDays), end.minutes, series.timeZone);
    if (endsAt > from && !excluded.has(startsAt.getTime())) {
      found.push({ startsAt, endsAt });
      if (found.length >= limit) break;
    }
  }
  return found;
}

/** When the last occurrence ends, for indexing; null repeats forever. */
export function seriesEnd(series: Series): Date | null {
  const rule = series.recurrence ? parseRecurrence(series.recurrence) : null;
  if (!rule) return series.endsAt;
  if (!rule.until && !rule.count) return null;
  const all = occurrences(
    { ...series, exdates: [] },
    series.startsAt,
    new Date(8_640_000_000_000_000),
    rule.count ?? 20_000,
  );
  return all.at(-1)?.endsAt ?? series.endsAt;
}
