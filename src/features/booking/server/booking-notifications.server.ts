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
            recipient: { select: { displayName: true } },
          },
        },
      },
    }),
    db.notificationOutbox.count({ where: { recipientId: memberId, readAt: null } }),
  ]);
  const notifications = rows.slice(0, 20).map((item) => {
    const booking = item.booking;
    const now = Date.now();
    return {
      id: item.id,
      kind: item.kind,
      createdAt: item.createdAt.toISOString(),
      readAt: item.readAt?.toISOString() ?? null,
      delivery: item.sentAt ? ("sent" as const) : ("queued" as const),
      booking: {
        id: booking.id,
        purpose: booking.purpose,
        location: booking.location,
        otherMember:
          booking.requesterId === memberId
            ? booking.recipient.displayName
            : booking.requester.displayName,
        startsAt: booking.startsAt.toISOString(),
        endsAt: booking.endsAt.toISOString(),
        expiresAt: booking.expiresAt.toISOString(),
        status:
          booking.status === "PENDING" && booking.expiresAt.getTime() <= now
            ? "EXPIRED"
            : booking.status === "CONFIRMED" && booking.endsAt.getTime() <= now
              ? "ENDED"
              : booking.status,
        incoming: booking.recipientId === memberId,
      },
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
