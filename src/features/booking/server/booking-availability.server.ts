import {
  defaultWorkingHours,
  mergeRanges,
  subtractRanges,
  suggestSlots,
  type TimeRange,
} from "@/features/booking/lib/booking-availability";
import type { Prisma } from "@/generated/prisma/client.js";
import { bookableMemberWhere } from "./booking.server";
import { websiteDb } from "@/server/db.server";
import { bookableByMember, busyRanges, eventOccurrences } from "./calendar-time.server";
import { bookingSlotMinutes } from "./booking-policy.server";
import { calendarPreferences } from "./availability-settings.server";

/** Members the viewer can invite. Trusted callers must authorize the viewer. */
export async function listBookableRecipients(viewerId: string) {
  const recipients = await websiteDb().member.findMany({
    where: { ...bookableMemberWhere, id: { not: viewerId } },
    orderBy: [
      { featured: "desc" },
      { featuredPosition: "asc" },
      { displayName: "asc" },
      { id: "asc" },
    ],
    select: {
      id: true,
      featured: true,
      displayName: true,
      title: true,
      avatarUpdatedAt: true,
      bookingSettings: { select: { accepting: true } },
    },
    take: 100,
  });
  const [recent, now] = await Promise.all([
    recentPartners(viewerId),
    // Only a hint beside each name: without it people can still be chosen.
    statusNow(recipients.map((recipient) => recipient.id)).catch(() => null),
  ]);
  return {
    recipients: recipients.map((recipient) => ({
      id: recipient.id,
      displayName: recipient.displayName,
      title: recipient.title,
      hasPhoto: Boolean(recipient.avatarUpdatedAt),
      accepting: recipient.bookingSettings?.accepting ?? true,
      // The directory's featured people lead the list as "teachers" (approved 2026-11-26).
      teacher: recipient.featured,
      /** Position among the people I met last; null if not among them. */
      recent: recent.includes(recipient.id) ? recent.indexOf(recipient.id) : null,
      status: now?.get(recipient.id) ?? null,
    })),
  };
}

/** The last few people I asked or was asked by, most recent first. */
async function recentPartners(viewerId: string) {
  const rows = await websiteDb().bookingParticipant.findMany({
    where: { OR: [{ memberId: viewerId }, { booking: { requesterId: viewerId } }] },
    orderBy: { invitedAt: "desc" },
    take: 60,
    select: { memberId: true, booking: { select: { requesterId: true } } },
  });
  const others = rows.map((row) =>
    row.memberId === viewerId ? row.booking.requesterId : row.memberId,
  );
  return [...new Set(others)].filter((id) => id !== viewerId).slice(0, 5);
}

type Status =
  | { kind: "free" | "off" | "outside" }
  /** null: busy for the next day or more. */
  | { kind: "busy"; until: string | null };

/** What each member is doing right now: nothing but times, as on their calendars. */
async function statusNow(memberIds: string[]) {
  const db = websiteDb();
  const now = new Date();
  const window = { startsAt: now, endsAt: new Date(now.getTime() + 86_400_000) };
  const [busy, off, working] = await Promise.all([
    busyRanges(db, memberIds, window),
    db.availabilityException.findMany({
      where: { memberId: { in: memberIds }, startsAt: { lte: now }, endsAt: { gt: now } },
      select: { memberId: true },
    }),
    bookableByMember(db, memberIds, window, { busy: [], ignorePause: true }),
  ]);
  return new Map<string, Status>(
    memberIds.map((id) => {
      if (off.some((row) => row.memberId === id)) return [id, { kind: "off" }];
      const current = mergeRanges(busy.filter((range) => range.memberId === id)).find(
        (range) => range.startsAt <= now && range.endsAt > now,
      );
      if (current)
        return [
          id,
          {
            kind: "busy",
            until: current.endsAt < window.endsAt ? current.endsAt.toISOString() : null,
          },
        ];
      const open = working.get(id)?.some((range) => range.startsAt <= now && range.endsAt > now);
      return [id, { kind: open ? "free" : "outside" }];
    }),
  );
}

/**
 * The soonest times everyone, the viewer included, is free within working hours over the
 * next two weeks. Only shared free times leave the server. Trusted callers authorize the
 * viewer and cap the number of people.
 */
/**
 * Times everyone is free. The length is the viewer's default meeting length (個人設定 ›
 * 行事曆偏好) unless given, rounded up to whole booking units and at least one.
 */
export async function suggestTimes(viewerId: string, memberIds: string[], length?: number) {
  const db = websiteDb();
  const ids = [...new Set(memberIds)].filter((id) => id !== viewerId);
  const members = await db.member.count({ where: { ...bookableMemberWhere, id: { in: ids } } });
  if (!ids.length || members !== ids.length) return [];
  // Invitees need 30 minutes' notice; a little more leaves time to send the request.
  const from = new Date(Date.now() + 45 * 60_000);
  const window = { startsAt: from, endsAt: new Date(from.getTime() + 14 * 86_400_000) };
  const working = await bookableByMember(db, [...ids, viewerId], window, {
    defaultRules: defaultWorkingHours,
    ignorePause: [viewerId],
  });
  const [stepMinutes, preferences] = await Promise.all([
    bookingSlotMinutes(db),
    calendarPreferences(db, viewerId),
  ]);
  const minutes = length ?? preferences.defaultMeetingMinutes;
  return suggestSlots([...working.values()], {
    from,
    minutes: Math.max(Math.ceil(minutes / stepMinutes), 1) * stepMinutes,
    count: 3,
    stepMinutes,
  }).map((range) => ({
    startsAt: range.startsAt.toISOString(),
    endsAt: range.endsAt.toISOString(),
  }));
}

const meetingView = {
  id: true,
  category: true,
  purpose: true,
  location: true,
  startsAt: true,
  endsAt: true,
  status: true,
  expiresAt: true,
  requesterId: true,
  requester: { select: { displayName: true } },
  participants: {
    select: {
      memberId: true,
      response: true,
      expiresAt: true,
      member: { select: { displayName: true } },
    },
    orderBy: { invitedAt: "asc" },
  },
} satisfies Prisma.BookingSelect;
type Meeting = Prisma.BookingGetPayload<{ select: typeof meetingView }>;

const waiting = (row: Meeting["participants"][number], now: Date) =>
  row.response === "PENDING" && row.expiresAt > now;

/** What every member may know of a progress report; null for any other category. */
function publicMeeting(booking: Meeting | undefined, now: Date) {
  if (booking?.category !== "PROGRESS") return null;
  return {
    id: booking.id,
    category: booking.category,
    purpose: booking.purpose,
    organizer: booking.requester.displayName,
    people: booking.participants
      .filter((row) => row.response === "ACCEPTED" || waiting(row, now))
      .map((row) => row.member.displayName),
  };
}

/**
 * Other members' calendars for arranging a meeting (approved 2026-10-08): public events
 * with title and location, private ones only as busy time; events shown as free are left
 * out. Notes and links never leave the server. `outside` is the time outside each person's
 * working hours and
 * `timeOff` their days off (never its note), both hints only; `shared` marks meetings the
 * viewer already has. Progress reports are public with their subject, place and people, also
 * while waiting for an answer (`pending`, which does not make anyone busy); other meetings
 * are only "會議" (approved 2026-11-26). Trusted callers authorize the viewer, cap the number
 * of people and bound the window.
 */
export async function peopleCalendars(viewerId: string, memberIds: string[], window: TimeRange) {
  const db = websiteDb();
  const ids = [...new Set(memberIds)].filter((id) => id !== viewerId);
  const members = await db.member.findMany({
    where: { ...bookableMemberWhere, id: { in: ids } },
    select: {
      id: true,
      displayName: true,
      avatarUpdatedAt: true,
      bookingSettings: { select: { accepting: true } },
    },
  });
  const listed = members.map((member) => member.id);
  const now = new Date();
  const [found, working, timeOff, unanswered] = await Promise.all([
    eventOccurrences(
      db,
      { memberId: { in: listed }, OR: [{ bookingId: { not: null } }, { showAs: "BUSY" }] },
      window,
    ),
    bookableByMember(db, listed, window),
    db.availabilityException.findMany({
      where: {
        memberId: { in: listed },
        startsAt: { lt: window.endsAt },
        endsAt: { gt: window.startsAt },
      },
      select: { memberId: true, startsAt: true, endsAt: true },
    }),
    db.booking.findMany({
      where: {
        category: "PROGRESS",
        startsAt: { lt: window.endsAt },
        endsAt: { gt: window.startsAt },
        OR: [
          { status: "PENDING", expiresAt: { gt: now }, requesterId: { in: listed } },
          {
            status: { in: ["PENDING", "CONFIRMED"] },
            participants: {
              some: { memberId: { in: listed }, response: "PENDING", expiresAt: { gt: now } },
            },
          },
        ],
      },
      select: meetingView,
      orderBy: { startsAt: "asc" },
      take: 200,
    }),
  ]);
  const confirmedIds = found.flatMap(({ event }) => event.bookingId ?? []);
  const bookingIds = [...confirmedIds, ...unanswered.map((booking) => booking.id)];
  const [mine, confirmed] = bookingIds.length
    ? await Promise.all([
        db.memberEvent.findMany({
          where: { memberId: viewerId, bookingId: { in: bookingIds }, status: "CONFIRMED" },
          select: { bookingId: true },
        }),
        db.booking.findMany({
          where: { id: { in: confirmedIds }, category: "PROGRESS" },
          select: meetingView,
        }),
      ])
    : [[], []];
  // Mine as an event, or as an invitation waiting for my answer.
  const shared = new Set([
    ...mine.map((event) => event.bookingId),
    ...unanswered
      .filter((booking) =>
        booking.participants.some((row) => row.memberId === viewerId && waiting(row, now)),
      )
      .map((booking) => booking.id),
  ]);
  const off = (memberId: string) =>
    mergeRanges(timeOff.filter((range) => range.memberId === memberId));
  const iso = (range: TimeRange) => ({
    startsAt: range.startsAt.toISOString(),
    endsAt: range.endsAt.toISOString(),
  });
  return members.map((member) => ({
    id: member.id,
    displayName: member.displayName,
    hasPhoto: Boolean(member.avatarUpdatedAt),
    accepting: member.bookingSettings?.accepting ?? true,
    events: [
      ...found
        .filter(({ event }) => event.memberId === member.id)
        .map(({ event, startsAt, endsAt }) => {
          const meeting = publicMeeting(
            confirmed.find((booking) => booking.id === event.bookingId),
            now,
          );
          return {
            key: `${member.id}:${event.id}:${startsAt.getTime()}`,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            allDay: event.allDay,
            pending: false,
            meeting,
            shared: event.bookingId !== null && shared.has(event.bookingId),
            title: meeting
              ? meeting.purpose
              : event.isPublic
                ? (event.title ?? (event.bookingId ? "會議" : "行程"))
                : null,
            location: meeting
              ? (confirmed.find((booking) => booking.id === event.bookingId)?.location ?? null)
              : event.isPublic
                ? event.location
                : null,
          };
        }),
      ...unanswered
        .filter(
          (booking) =>
            (booking.status === "PENDING" && booking.requesterId === member.id) ||
            booking.participants.some((row) => row.memberId === member.id && waiting(row, now)),
        )
        .map((booking) => ({
          key: `${member.id}:pending:${booking.id}`,
          startsAt: booking.startsAt.toISOString(),
          endsAt: booking.endsAt.toISOString(),
          allDay: false,
          pending: true,
          meeting: publicMeeting(booking, now),
          shared: shared.has(booking.id),
          title: booking.purpose,
          location: booking.location,
        })),
    ],
    // Working time minus busy, so the rest is "outside hours" (busy is drawn on top anyway).
    outside: subtractRanges([window], [...(working.get(member.id) ?? []), ...off(member.id)]).map(
      iso,
    ),
    timeOff: off(member.id).map(iso),
  }));
}
