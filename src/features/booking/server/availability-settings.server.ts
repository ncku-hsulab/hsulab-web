import { websiteDb } from "@/server/db.server";
import { type BookingPolicy, type WeeklyRule } from "@/features/booking/lib/booking-availability";
import { isTimeZone } from "@/features/booking/lib/zoned-time";
import { assertMemberId, assertWindow, BookingError, serializable } from "./booking.server";
import { bookingPolicy } from "./calendar-time.server";

// Trusted server callers authenticate the member; this module is not an HTTP API.

export const durationChoices = [15, 30, 45, 60, 90, 120] as const;

export async function getAvailabilitySettings(memberId: string, now = new Date()) {
  assertMemberId(memberId);
  const db = websiteDb();
  const [policy, rules, timeOff, extras] = await Promise.all([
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
    db.memberAvailability.findMany({
      where: { memberId, endsAt: { gt: now } },
      orderBy: { startsAt: "asc" },
      take: 100,
      select: { id: true, startsAt: true, endsAt: true, timeZone: true },
    }),
  ]);
  return { policy, rules, timeOff, extras };
}

export async function saveBookingPolicy(memberId: string, policy: BookingPolicy) {
  assertMemberId(memberId);
  const durations = [...new Set(policy.durations)].sort((a, b) => a - b);
  if (
    !isTimeZone(policy.timeZone) ||
    !durations.length ||
    durations.some((minutes) => !(durationChoices as readonly number[]).includes(minutes)) ||
    !Number.isInteger(policy.bufferMinutes) ||
    policy.bufferMinutes < 0 ||
    policy.bufferMinutes > 240 ||
    policy.bufferMinutes % 5 ||
    !Number.isInteger(policy.minNoticeMinutes) ||
    policy.minNoticeMinutes < 0 ||
    policy.minNoticeMinutes > 43_200 ||
    !Number.isInteger(policy.maxDaysAhead) ||
    policy.maxDaysAhead < 1 ||
    policy.maxDaysAhead > 365
  )
    throw new BookingError("INVALID");
  const data = { ...policy, durations };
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

/** A one-off extra bookable slot outside the weekly hours. */
export async function addAvailability(input: {
  memberId: string;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
}) {
  assertMemberId(input.memberId);
  assertWindow(input);
  return serializable(async (tx) => {
    const open = await tx.memberAvailability.count({
      where: { memberId: input.memberId, endsAt: { gt: new Date() } },
    });
    if (open >= 100) throw new BookingError("RATE_LIMIT");
    const overlap = await tx.memberAvailability.findFirst({
      where: {
        memberId: input.memberId,
        startsAt: { lt: input.endsAt },
        endsAt: { gt: input.startsAt },
      },
      select: { id: true },
    });
    if (overlap) throw new BookingError("CONFLICT");
    return tx.memberAvailability.create({ data: input });
  });
}

export async function removeAvailability(memberId: string, id: string) {
  assertMemberId(memberId);
  const deleted = await websiteDb().memberAvailability.deleteMany({ where: { id, memberId } });
  if (!deleted.count) throw new BookingError("NOT_FOUND");
}
