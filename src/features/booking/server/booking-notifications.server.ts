import { websiteDb } from "@/server/db.server";
import { BookingError } from "./booking.server";

// Trusted server callers must authenticate the recipient, as for booking.server.
export async function listBookingNotifications(
  memberId: string,
  before?: { id: string; createdAt: string },
) {
  const db = websiteDb();
  const [rows, unreadCount] = await Promise.all([
    db.notificationOutbox.findMany({
      where: {
        recipientId: memberId,
        ...(before && {
          OR: [
            { createdAt: { lt: new Date(before.createdAt) } },
            { createdAt: new Date(before.createdAt), id: { lt: before.id } },
          ],
        }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 21,
      include: {
        booking: {
          include: {
            requester: { select: { displayName: true } },
            participants: { select: { memberId: true, response: true, expiresAt: true } },
          },
        },
        event: {
          select: {
            id: true,
            title: true,
            location: true,
            allDay: true,
            booking: { select: { category: true, purpose: true, location: true } },
          },
        },
      },
    }),
    db.notificationOutbox.count({ where: { recipientId: memberId, readAt: null } }),
  ]);
  const actorIds = [...new Set(rows.map((row) => row.actorId).filter(Boolean))] as string[];
  const actors = actorIds.length
    ? await db.member.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, displayName: true },
      })
    : [];
  const now = Date.now();
  const notifications = rows.slice(0, 20).map((item) => {
    const booking = item.booking;
    const actor = actors.find((member) => member.id === item.actorId)?.displayName ?? null;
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
    return {
      id: item.id,
      kind: item.kind,
      actor,
      createdAt: item.createdAt.toISOString(),
      readAt: item.readAt?.toISOString() ?? null,
      // In-app read state and outside delivery are independent.
      delivery: item.sentAt || item.pushSentAt ? ("sent" as const) : ("queued" as const),
      channels: { email: item.emailState, push: item.pushState },
      booking: booking
        ? {
            id: booking.id,
            category: booking.category,
            purpose: booking.purpose,
            location: booking.location,
            otherMember:
              booking.requesterId === memberId ? (actor ?? "") : booking.requester.displayName,
            startsAt: booking.startsAt.toISOString(),
            endsAt: booking.endsAt.toISOString(),
            status,
            // Waiting for my answer: show accept/decline in the list.
            awaitingMe: mine?.response === "PENDING" && mine.expiresAt.getTime() > now,
            incoming: booking.requesterId !== memberId,
          }
        : null,
      reminder: item.event
        ? {
            eventId: item.event.id,
            category: item.event.booking?.category ?? null,
            title: item.event.booking?.purpose ?? item.event.title ?? "",
            location: item.event.booking?.location ?? item.event.location,
            allDay: item.event.allDay,
            occurrenceAt: item.occurrenceAt?.toISOString() ?? null,
          }
        : null,
    };
  });
  const last = notifications.at(-1);
  return {
    notifications,
    unreadCount,
    nextCursor: rows.length > 20 && last ? { id: last.id, createdAt: last.createdAt } : null,
  };
}

export async function markBookingNotificationRead(memberId: string, id: string) {
  const db = websiteDb();
  await db.notificationOutbox.updateMany({
    where: { id, recipientId: memberId, readAt: null },
    data: { readAt: new Date() },
  });
  const row = await db.notificationOutbox.findFirst({
    where: { id, recipientId: memberId },
    select: { readAt: true },
  });
  if (!row) throw new BookingError("NOT_FOUND");
  if (!row.readAt) throw new BookingError("UNAVAILABLE");
  return row.readAt.toISOString();
}

export async function markAllNotificationsRead(memberId: string) {
  await websiteDb().notificationOutbox.updateMany({
    where: { recipientId: memberId, readAt: null },
    data: { readAt: new Date() },
  });
}
