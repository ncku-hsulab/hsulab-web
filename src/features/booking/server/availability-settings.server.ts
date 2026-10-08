import { websiteDb } from "@/server/db.server";
import { type BookingPolicy, type WeeklyRule } from "@/features/booking/lib/booking-availability";
import { isTimeZone } from "@/features/booking/lib/zoned-time";
import { assertMemberId, assertWindow, BookingError } from "./booking.server";
import { bookingPolicy } from "./calendar-time.server";

// Trusted server callers authenticate the member; this module is not an HTTP API.

export async function getAvailabilitySettings(memberId: string, now = new Date()) {
  assertMemberId(memberId);
  const db = websiteDb();
  const [policy, rules, timeOff] = await Promise.all([
    bookingPolicy(db, memberId),
    db.availabilityRule.findMany({
      where: { memberId },
      orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
      select: { weekday: true, startMinute: true, endMinute: true },
    }),
    db.availabilityException.findMany({
      where: { memberId, endsAt: { gt: now } },
      orderBy: { startsAt: "asc" },
      take: 100,
      select: { id: true, startsAt: true, endsAt: true, note: true },
    }),
  ]);
  return { policy, rules, timeOff };
}

/** Taking bookings or paused, and the time zone the weekly hours are in. */
export async function saveBookingPolicy(memberId: string, policy: BookingPolicy) {
  assertMemberId(memberId);
  if (!isTimeZone(policy.timeZone)) throw new BookingError("INVALID");
  const data = { accepting: policy.accepting, timeZone: policy.timeZone };
  await websiteDb().bookingSettings.upsert({
    where: { memberId },
    create: { memberId, ...data },
    update: data,
  });
  return data;
}

/** Replaces the weekly hours as a whole, so the editor saves exactly what it shows. */
export async function saveWeeklyRules(memberId: string, rules: WeeklyRule[]) {
  assertMemberId(memberId);
  if (rules.length > 42) throw new BookingError("INVALID");
  const sorted = [...rules].sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
  for (const [index, rule] of sorted.entries()) {
    const previous = sorted[index - 1];
    if (
      !Number.isInteger(rule.weekday) ||
      rule.weekday < 0 ||
      rule.weekday > 6 ||
      !Number.isInteger(rule.startMinute) ||
      !Number.isInteger(rule.endMinute) ||
      rule.startMinute < 0 ||
      rule.endMinute > 1440 ||
      rule.startMinute >= rule.endMinute ||
      rule.startMinute % 15 ||
      rule.endMinute % 15 ||
      (previous && previous.weekday === rule.weekday && previous.endMinute > rule.startMinute)
    )
      throw new BookingError("INVALID");
  }
  await websiteDb().$transaction([
    websiteDb().availabilityRule.deleteMany({ where: { memberId } }),
    websiteDb().availabilityRule.createMany({
      data: sorted.map((rule) => ({ memberId, ...rule })),
    }),
  ]);
  return sorted;
}

/** Time off, e.g. a vacation or "no meetings in December"; up to a year at a time. */
export async function addTimeOff(
  memberId: string,
  input: { startsAt: Date; endsAt: Date; note?: string | null },
) {
  assertMemberId(memberId);
  assertWindow({ ...input, timeZone: "UTC" });
  if (
    input.endsAt.getTime() - input.startsAt.getTime() > 366 * 86_400_000 ||
    input.endsAt.getTime() <= Date.now() ||
    (input.note?.length ?? 0) > 100
  )
    throw new BookingError("INVALID");
  const db = websiteDb();
  const open = await db.availabilityException.count({
    where: { memberId, endsAt: { gt: new Date() } },
  });
  if (open >= 100) throw new BookingError("RATE_LIMIT");
  return db.availabilityException.create({
    data: {
      memberId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      note: input.note?.trim() || null,
    },
  });
}

export async function removeTimeOff(memberId: string, id: string) {
  assertMemberId(memberId);
  const deleted = await websiteDb().availabilityException.deleteMany({
    where: { id, memberId },
  });
  if (!deleted.count) throw new BookingError("NOT_FOUND");
}
