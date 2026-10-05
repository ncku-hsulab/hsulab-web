import { EventStatus, type Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import {
  bookableRanges,
  defaultBookingPolicy,
  type BookingPolicy,
  type TimeRange,
} from "@/features/booking/lib/booking-availability";
import { occurrences } from "@/features/booking/lib/recurrence";

type Db = Prisma.TransactionClient | ReturnType<typeof websiteDb>;

/** Events that overlap the window, recurring series expanded into occurrences. */
export async function eventOccurrences(
  db: Db,
  where: Prisma.MemberEventWhereInput,
  window: TimeRange,
  limit = 1000,
) {
  const rows = await db.memberEvent.findMany({
    // AND keeps the caller's own OR (e.g. busy-or-booking) from being overwritten.
    where: {
      AND: [
        where,
        { status: EventStatus.CONFIRMED, startsAt: { lt: window.endsAt } },
        {
          OR: [
            { recurrence: null, endsAt: { gt: window.startsAt } },
            {
              recurrence: { not: null },
              OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gt: window.startsAt } }],
            },
          ],
        },
      ],
    },
    orderBy: { startsAt: "asc" },
    take: limit + 1,
  });
  if (rows.length > limit) throw new Error("Too many events in one window");
  return rows.flatMap((row) =>
    occurrences(row, window.startsAt, window.endsAt, 400).map((occurrence) => ({
      event: row,
      ...occurrence,
    })),
  );
}

/**
 * Times the given members are busy: booking events always, personal events unless
 * marked "free". Only the times leave this function, never titles.
 */
export async function busyRanges(db: Db, memberIds: string[], window: TimeRange) {
  const found = await eventOccurrences(
    db,
    {
      memberId: { in: memberIds },
      OR: [{ bookingId: { not: null } }, { showAs: "BUSY" }],
    },
    window,
  );
  return found.map(({ event, startsAt, endsAt }) => ({
    memberId: event.memberId,
    startsAt,
    endsAt,
  }));
}

export async function bookingPolicy(db: Db, memberId: string): Promise<BookingPolicy> {
  const settings = await db.bookingSettings.findUnique({ where: { memberId } });
  return settings
    ? {
        accepting: settings.accepting,
        timeZone: settings.timeZone,
        durations: settings.durations,
        bufferMinutes: settings.bufferMinutes,
        minNoticeMinutes: settings.minNoticeMinutes,
        maxDaysAhead: settings.maxDaysAhead,
      }
    : defaultBookingPolicy;
}

/**
 * Bookable ranges for several members over one window, from their weekly hours, extra
 * slots, time off and busy times. `forAcceptance` drops notice and horizon: a member
 * may still accept an invitation that has come close.
 */
export async function bookableByMember(
  db: Db,
  memberIds: string[],
  window: TimeRange,
  now: Date,
  options: {
    forAcceptance?: boolean;
    busy?: { memberId: string; startsAt: Date; endsAt: Date }[];
  } = {},
) {
  if (!memberIds.length) return new Map<string, TimeRange[]>();
  const padded = {
    startsAt: new Date(window.startsAt.getTime() - 240 * 60_000),
    endsAt: new Date(window.endsAt.getTime() + 240 * 60_000),
  };
  const [settings, rules, extras, timeOff, busy] = await Promise.all([
    db.bookingSettings.findMany({ where: { memberId: { in: memberIds } } }),
    db.availabilityRule.findMany({ where: { memberId: { in: memberIds } } }),
    db.memberAvailability.findMany({
      where: { memberId: { in: memberIds }, endsAt: { gt: now } },
      select: { memberId: true, startsAt: true, endsAt: true },
    }),
    db.availabilityException.findMany({
      where: {
        memberId: { in: memberIds },
        startsAt: { lt: window.endsAt },
        endsAt: { gt: window.startsAt },
      },
      select: { memberId: true, startsAt: true, endsAt: true },
    }),
    options.busy ?? busyRanges(db, memberIds, padded),
  ]);
  const result = new Map<string, TimeRange[]>();
  for (const memberId of memberIds) {
    const row = settings.find((item) => item.memberId === memberId);
    const policy: BookingPolicy = row
      ? {
          accepting: row.accepting,
          timeZone: row.timeZone,
          durations: row.durations,
          bufferMinutes: row.bufferMinutes,
          minNoticeMinutes: row.minNoticeMinutes,
          maxDaysAhead: row.maxDaysAhead,
        }
      : defaultBookingPolicy;
    const effective = options.forAcceptance
      ? { ...policy, minNoticeMinutes: -1e7, maxDaysAhead: 3650 }
      : policy;
    const mine = <T extends { memberId: string }>(items: T[]) =>
      items.filter((item) => item.memberId === memberId);
    result.set(
      memberId,
      bookableRanges({
        window,
        now,
        policy: effective,
        rules: mine(rules),
        extras: mine(extras),
        timeOff: mine(timeOff),
        busy: mine(busy),
      }),
    );
  }
  return result;
}
