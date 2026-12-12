import { lastInvitationDeadline, pendingInvitation } from "./invitation.server";
import { createServerFn } from "@tanstack/react-start";
import { readOnlyRequest } from "@/app/read-only-request";
import { z } from "zod";
import { BookingStatus, type ParticipantResponse } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import {
  listBookableRecipients,
  peopleCalendars,
  suggestTimes,
} from "./booking-availability.server";
import { BookingError, listBookingHistory } from "./booking.server";
import { countUnreadActivity } from "./booking-notifications.server";
import { calendarPreferences } from "./availability-settings.server";
import { searchCalendar } from "./calendar-search.server";
import { eventOccurrences, bookingPolicy } from "./calendar-time.server";
import { requireMember } from "./member-guard.server";
import { bookingSlotMinutes } from "./booking-policy.server";

const windowSchema = z.object({ startsAt: z.iso.datetime(), endsAt: z.iso.datetime() });

function boundedWindow(data: z.infer<typeof windowSchema>, maxDays: number) {
  const now = Date.now();
  const window = { startsAt: new Date(data.startsAt), endsAt: new Date(data.endsAt) };
  if (
    window.startsAt >= window.endsAt ||
    window.endsAt.getTime() - window.startsAt.getTime() > maxDays * 86_400_000 ||
    window.startsAt.getTime() < now - 2 * 366 * 86_400_000 ||
    window.endsAt.getTime() > now + 2 * 366 * 86_400_000
  )
    throw new BookingError("INVALID");
  return window;
}

const participantView = {
  select: {
    memberId: true,
    response: true,
    expiresAt: true,
    member: { select: { displayName: true, avatarUpdatedAt: true } },
  },
  orderBy: { invitedAt: "asc" as const },
};

function participants(
  rows: {
    memberId: string;
    response: ParticipantResponse;
    member: { displayName: string; avatarUpdatedAt: Date | null };
  }[],
) {
  return rows.map((row) => ({
    id: row.memberId,
    name: row.member.displayName,
    hasPhoto: Boolean(row.member.avatarUpdatedAt),
    response: row.response,
  }));
}

/** The member's calendar for a window (day, week or a month grid: up to 43 days). */
export const getCalendar = createServerFn({ method: "GET" })
  .validator(windowSchema)
  .handler(async ({ data }) => {
    const memberId = await requireMember();
    const window = boundedWindow(data, 43);
    const db = websiteDb();
    const now = new Date();
    const [found, invitations, organizing, policy, unreadCount, slotMinutes, preferences] =
      await Promise.all([
        eventOccurrences(db, { memberId }, window),
        db.bookingParticipant.findMany({
          where: {
            memberId,
            ...pendingInvitation(now),
            booking: { status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] } },
          },
          orderBy: { expiresAt: "asc" },
          take: 30,
          include: {
            booking: {
              include: {
                requester: { select: { displayName: true } },
                participants: participantView,
              },
            },
          },
        }),
        db.booking.findMany({
          where: {
            requesterId: memberId,
            endsAt: { gt: now },
            OR: [
              { status: BookingStatus.PENDING, participants: { some: pendingInvitation(now) } },
              { status: BookingStatus.CONFIRMED },
            ],
          },
          orderBy: { startsAt: "asc" },
          take: 30,
          include: { participants: participantView },
        }),
        bookingPolicy(db, memberId),
        countUnreadActivity(memberId, now),
        bookingSlotMinutes(db),
        calendarPreferences(db, memberId),
      ]);
    const bookingIds = [...new Set(found.map((item) => item.event.bookingId).filter(Boolean))];
    const bookings = bookingIds.length
      ? await db.booking.findMany({
          where: { id: { in: bookingIds as string[] } },
          include: {
            requester: { select: { displayName: true } },
            participants: participantView,
          },
        })
      : [];
    return {
      timeZone: policy.timeZone,
      slotMinutes,
      preferences,
      unreadCount,
      events: found.map(({ event, startsAt, endsAt }) => {
        const booking = bookings.find((item) => item.id === event.bookingId);
        return {
          key: `${event.id}:${startsAt.getTime()}`,
          id: event.id,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          // The series start, for editing; the occurrence start identifies one repeat.
          seriesStartsAt: event.startsAt.toISOString(),
          seriesEndsAt: event.endsAt.toISOString(),
          allDay: event.allDay,
          title: booking?.purpose ?? event.title ?? "",
          location: booking?.location ?? event.location,
          url: booking?.url ?? event.url,
          notes: booking?.notes ?? event.notes,
          showAs: booking ? ("BUSY" as const) : event.showAs,
          isPublic: event.isPublic,
          recurrence: event.recurrence,
          alerts: event.alerts,
          timeZone: event.timeZone,
          booking: booking
            ? {
                id: booking.id,
                category: booking.category,
                organizer: booking.requester.displayName,
                isOrganizer: booking.requesterId === memberId,
                status: booking.status,
                participants: participants(booking.participants),
              }
            : null,
        };
      }),
      invitations: invitations.map(({ booking, expiresAt }) => ({
        bookingId: booking.id,
        from: booking.requester.displayName,
        category: booking.category,
        purpose: booking.purpose,
        location: booking.location,
        url: booking.url,
        notes: booking.notes,
        startsAt: booking.startsAt.toISOString(),
        endsAt: booking.endsAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        participants: participants(booking.participants),
      })),
      organizing: organizing.map((booking) => ({
        bookingId: booking.id,
        category: booking.category,
        purpose: booking.purpose,
        location: booking.location,
        url: booking.url,
        notes: booking.notes,
        status: booking.status,
        startsAt: booking.startsAt.toISOString(),
        endsAt: booking.endsAt.toISOString(),
        expiresAt: lastInvitationDeadline(booking, now).toISOString(),
        participants: participants(booking.participants),
      })),
    };
  });

/** Members the viewer can invite. */
export const getBookingOptions = createServerFn({ method: "GET" }).handler(async () =>
  listBookableRecipients(await requireMember()),
);

/** The chosen people's calendars over the visible days, for arranging a meeting. */
export const getPeopleCalendarsFn = createServerFn({ method: "GET" })
  .validator(windowSchema.extend({ memberIds: z.array(z.string().min(8).max(128)).min(1).max(8) }))
  .handler(async ({ data }) => {
    const memberId = await requireMember();
    const window = boundedWindow(data, 8);
    return peopleCalendars(memberId, data.memberIds, window);
  });

/** The soonest times the chosen people and I are all free. */
export const getSuggestedTimesFn = createServerFn({ method: "GET" })
  .validator(z.object({ memberIds: z.array(z.string().min(8).max(128)).min(1).max(8) }))
  .handler(async ({ data }) => suggestTimes(await requireMember(), data.memberIds));

export const getBookingHistory = createServerFn({ method: "GET" }).handler(async () =>
  listBookingHistory(await requireMember(), new Date()),
);

/**
 * My own events and meetings matching a title, place or note. POST keeps the search text
 * out of URLs and access logs.
 */
export const searchCalendarFn = createServerFn({ method: "POST" })
  .middleware([readOnlyRequest])
  .validator(z.object({ query: z.string().trim().min(1).max(60) }))
  .handler(async ({ data }) => searchCalendar(await requireMember(), data.query));
