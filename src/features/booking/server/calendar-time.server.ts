import { EventStatus, type Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import {
  bookableRanges,
  defaultBookingPolicy,
  type BookingPolicy,
  type TimeRange,
  type WeeklyRule,
} from "@/features/booking/lib/booking-availability";
import { occurrences } from "@/features/booking/lib/recurrence";

type Db = Prisma.TransactionClient | ReturnType<typeof websiteDb>;

/** Confirmed events that may have an occurrence in the window (series still to expand). */
export function inWindowWhere(
  where: Prisma.MemberEventWhereInput,
  window: TimeRange,
): Prisma.MemberEventWhereInput {
  // AND keeps the caller's own OR (e.g. busy-or-booking) from being overwritten.
  return {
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
  };
}

/** Events that overlap the window, recurring series expanded into occurrences. */
export async function eventOccurrences(
  db: Db,
  where: Prisma.MemberEventWhereInput,
  window: TimeRange,
  limit = 1000,
) {
  const rows = await db.memberEvent.findMany({
    where: inWindowWhere(where, window),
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
    ? { accepting: settings.accepting, timeZone: settings.timeZone }
    : defaultBookingPolicy;
}

/**
 * Working time for several members over one window, from their weekly hours, time off
 * and busy times: the hint shown when arranging a meeting, not a limit.
 */
export async function bookableByMember(
  db: Db,
  memberIds: string[],
  window: TimeRange,
  options: {
    busy?: { memberId: string; startsAt: Date; endsAt: Date }[];
    /** Used for members who have set no weekly hours; otherwise all day counts. */
    defaultRules?: WeeklyRule[];
    /** Whose pause on being booked does not matter (the organizer's own, or everyone's). */
    ignorePause?: true | string[];
  } = {},
) {
  if (!memberIds.length) return new Map<string, TimeRange[]>();
  const [settings, rules, timeOff, busy] = await Promise.all([
    db.bookingSettings.findMany({ where: { memberId: { in: memberIds } } }),
    db.availabilityRule.findMany({ where: { memberId: { in: memberIds } } }),
    db.availabilityException.findMany({
      where: {
        memberId: { in: memberIds },
        startsAt: { lt: window.endsAt },
        endsAt: { gt: window.startsAt },
      },
      select: { memberId: true, startsAt: true, endsAt: true },
    }),
    options.busy ?? busyRanges(db, memberIds, window),
  ]);
  const result = new Map<string, TimeRange[]>();
  for (const memberId of memberIds) {
    const row = settings.find((item) => item.memberId === memberId);
    const policy: BookingPolicy = row
      ? { accepting: row.accepting, timeZone: row.timeZone }
      : defaultBookingPolicy;
    const weekly = rules.filter((rule) => rule.memberId === memberId);
    const mine = <T extends { memberId: string }>(items: T[]) =>
      items.filter((item) => item.memberId === memberId);
    result.set(
      memberId,
      bookableRanges({
        window,
        policy:
          options.ignorePause === true || options.ignorePause?.includes(memberId)
            ? { ...policy, accepting: true }
            : policy,
        rules: weekly.length ? weekly : (options.defaultRules ?? []),
        timeOff: mine(timeOff),
        busy: mine(busy),
      }),
    );
  }
  return result;
}
