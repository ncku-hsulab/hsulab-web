import { pendingInvitation } from "./invitation.server";
import { BookingStatus, EventStatus, ParticipantResponse } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { occurrences } from "@/features/booking/lib/recurrence";
import { assertMemberId, BookingError } from "./booking.server";

// Trusted server callers authenticate the member. Only the member's own calendar is
// searched: their events and the meetings they organize or were invited to.

const maxResults = 30;

/** The occurrence to show for a series: the next one, else the last before now. */
function shownOccurrence(
  event: Parameters<typeof occurrences>[0],
  now: Date,
): { startsAt: Date; endsAt: Date } | null {
  const next = occurrences(event, now, new Date(now.getTime() + 2 * 366 * 86_400_000), 1)[0];
  if (next) return next;
  const past = occurrences(event, new Date(now.getTime() - 2 * 366 * 86_400_000), now, 1000);
  return past.at(-1) ?? null;
}

export async function searchCalendar(memberId: string, rawQuery: string, now = new Date()) {
  assertMemberId(memberId);
  const query = rawQuery.trim();
  if (!query || query.length > 60) throw new BookingError("INVALID");
  const db = websiteDb();
  const text = { contains: query, mode: "insensitive" as const };
  const [events, bookings] = await Promise.all([
    db.memberEvent.findMany({
      where: {
        memberId,
        bookingId: null,
        status: EventStatus.CONFIRMED,
        OR: [{ title: text }, { location: text }, { notes: text }],
      },
      orderBy: { startsAt: "desc" },
      take: maxResults,
    }),
    db.booking.findMany({
      where: {
        status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
        AND: [
          {
            OR: [
              {
                requesterId: memberId,
                OR: [
                  { status: BookingStatus.CONFIRMED },
                  { participants: { some: pendingInvitation(now) } },
                ],
              },
              {
                participants: {
                  some: {
                    memberId,
                    OR: [{ response: ParticipantResponse.ACCEPTED }, pendingInvitation(now)],
                  },
                },
              },
            ],
          },
          { OR: [{ purpose: text }, { location: text }, { notes: text }] },
        ],
      },
      orderBy: { startsAt: "desc" },
      take: maxResults,
      include: {
        requester: { select: { displayName: true } },
        participants: { select: { member: { select: { displayName: true } } } },
      },
    }),
  ]);
  const results = [
    ...events.flatMap((event) => {
      const shown = shownOccurrence(event, now);
      if (!shown) return [];
      return [
        {
          key: `event:${event.id}`,
          title: event.title ?? "",
          category: null,
          location: event.location,
          allDay: event.allDay,
          recurring: Boolean(event.recurrence),
          startsAt: shown.startsAt.toISOString(),
          endsAt: shown.endsAt.toISOString(),
          people: null,
          pending: false,
          eventId: event.id,
          bookingId: null,
        },
      ];
    }),
    ...bookings.map((booking) => ({
      key: `booking:${booking.id}`,
      title: booking.purpose,
      category: booking.category,
      location: booking.location,
      allDay: false,
      recurring: false,
      startsAt: booking.startsAt.toISOString(),
      endsAt: booking.endsAt.toISOString(),
      people:
        booking.requesterId === memberId
          ? booking.participants.map((row) => row.member.displayName).join("、")
          : booking.requester.displayName,
      pending: booking.status === BookingStatus.PENDING,
      eventId: null,
      bookingId: booking.id,
    })),
  ];
  // Upcoming first (soonest on top), then the past (most recent on top), as on the iPhone.
  const at = now.toISOString();
  const upcoming = results
    .filter((item) => item.endsAt > at)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = results
    .filter((item) => item.endsAt <= at)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return [...upcoming, ...past].slice(0, maxResults);
}
