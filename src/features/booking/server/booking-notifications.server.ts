import { canAnswerInvitation } from "./invitation.server";
import { websiteDb } from "@/server/db.server";
import {
  countUnread,
  inboxDays,
  listInbox,
  markAllRead,
  markRead,
  type InboxCursor,
} from "@/features/notifications/server/inbox.server";
import { BookingError } from "./booking.server";
import { bookingKindOf } from "./booking-topics";

/** How long a notification stays in 動態 at most. */
export const activityDays = inboxDays;

/** Unread notifications that 動態 shows (the badge). */
export const countUnreadActivity = (memberId: string, now = new Date()) =>
  countUnread(memberId, now);

/**
 * 動態 reads the inbox (Notification) and adds what the calendar needs to open each item:
 * a booking's current state (answered, closed, ended) or a reminder's event. Other topics
 * (collaboration, membership, system) come with their rendered title and deep link.
 * Trusted server callers must authenticate the recipient, as for booking.server.
 */
export async function listBookingNotifications(
  memberId: string,
  before?: InboxCursor,
  at = new Date(),
) {
  const db = websiteDb();
  const page = await listInbox(memberId, { before }, at);
  // A reminder for a booking's event also shows that booking, as before.
  const bookingOf = (item: (typeof page.items)[number]) =>
    item.subject.type === "booking"
      ? item.subject.id
      : ((item.data as { bookingId?: string | null }).bookingId ?? null);
  const ids = (type: string) => [
    ...new Set(
      page.items.flatMap((item) =>
        type === "booking"
          ? (bookingOf(item) ?? [])
          : item.subject.type === type
            ? [item.subject.id]
            : [],
      ),
    ),
  ];
  const [bookings, events] = await Promise.all([
    db.booking.findMany({
      where: { id: { in: ids("booking") } },
      include: {
        requester: { select: { displayName: true } },
        participants: { select: { memberId: true, response: true, expiresAt: true } },
      },
    }),
    db.memberEvent.findMany({
      where: { id: { in: ids("event") } },
      select: {
        id: true,
        title: true,
        location: true,
        allDay: true,
        booking: { select: { category: true, purpose: true, location: true } },
      },
    }),
  ]);
  const now = at.getTime();
  const notifications = page.items.map((item) => {
    const bookingId = bookingOf(item);
    const booking = bookingId ? bookings.find((row) => row.id === bookingId) : undefined;
    const event =
      item.subject.type === "event" ? events.find((row) => row.id === item.subject.id) : undefined;
    const mine = booking?.participants.find((row) => row.memberId === memberId);
    const status = !booking
      ? null
      : booking.status === "CONFIRMED" && booking.endsAt.getTime() <= now
        ? "ENDED"
        : booking.status === "PENDING" &&
            mine?.response === "PENDING" &&
            mine.expiresAt.getTime() <= now
          ? "EXPIRED"
          : booking.status;
    const facts = item.data as { startsAt?: string; endsAt?: string };
    return {
      id: item.id,
      kind: bookingKindOf[item.topic] ?? null,
      topic: item.topic,
      category: item.category,
      title: item.title,
      body: item.body,
      url: item.url,
      actor: item.actor,
      createdAt: item.createdAt,
      readAt: item.readAt,
      delivery: item.delivery,
      channels: item.channels,
      booking: booking
        ? {
            id: booking.id,
            category: booking.category,
            purpose: booking.purpose,
            location: booking.location,
            otherMember:
              booking.requesterId === memberId ? (item.actor ?? "") : booking.requester.displayName,
            startsAt: booking.startsAt.toISOString(),
            endsAt: booking.endsAt.toISOString(),
            status,
            // Waiting for my answer: show accept/decline in the list.
            awaitingMe: !!mine && canAnswerInvitation(booking, mine, at),
            incoming: booking.requesterId !== memberId,
          }
        : null,
      reminder:
        item.topic === "reminder.event"
          ? {
              eventId: item.subject.id,
              category: event?.booking?.category ?? null,
              title: event?.booking?.purpose ?? event?.title ?? "",
              location: event?.booking?.location ?? event?.location ?? null,
              allDay: event?.allDay ?? false,
              occurrenceAt: facts.startsAt ?? null,
              occurrenceEnd: facts.endsAt ?? null,
            }
          : null,
    };
  });
  return { notifications, unreadCount: page.unreadCount, nextCursor: page.nextCursor };
}

export async function markBookingNotificationRead(memberId: string, id: string) {
  const readAt = await markRead(memberId, id);
  if (readAt === undefined) throw new BookingError("NOT_FOUND");
  if (!readAt) throw new BookingError("UNAVAILABLE");
  return readAt;
}

export async function markAllNotificationsRead(memberId: string) {
  await markAllRead(memberId);
}
