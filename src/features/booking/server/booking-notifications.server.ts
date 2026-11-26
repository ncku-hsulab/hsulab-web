import { EventStatus, type Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { BookingError } from "./booking.server";

/** How long a notification stays in 動態 at most. */
export const activityDays = 30;

/**
 * 動態 is what is still current: notifications from the last 30 days whose subject has not
 * passed. A booking notice stays until that meeting ends; a reminder until its occurrence
 * ends, and never for an event that was deleted. Finished meetings live on in 紀錄, and
 * the unread badge counts exactly what the list can show.
 */
export function activityWhere(memberId: string, now: Date): Prisma.NotificationOutboxWhereInput {
  return {
    recipientId: memberId,
    createdAt: { gte: new Date(now.getTime() - activityDays * 86_400_000) },
    OR: [
      { kind: { not: "REMINDER" }, booking: { is: { endsAt: { gt: now } } } },
      {
        kind: "REMINDER",
        occurrenceEnd: { gt: now },
        event: { is: { status: EventStatus.CONFIRMED } },
      },
    ],
  };
}

/** Unread notifications that 動態 shows (the badge). */
export function countUnreadActivity(memberId: string, now = new Date()) {
  return websiteDb().notificationOutbox.count({
    where: { ...activityWhere(memberId, now), readAt: null },
  });
}

// Trusted server callers must authenticate the recipient, as for booking.server.
export async function listBookingNotifications(
  memberId: string,
  before?: { id: string; createdAt: string },
  at = new Date(),
) {
  const db = websiteDb();
  const [rows, unreadCount] = await Promise.all([
    db.notificationOutbox.findMany({
      where: {
        AND: [activityWhere(memberId, at)],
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
    countUnreadActivity(memberId, at),
  ]);
  const actorIds = [...new Set(rows.map((row) => row.actorId).filter(Boolean))] as string[];
  const actors = actorIds.length
    ? await db.member.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, displayName: true },
      })
    : [];
  const now = at.getTime();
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
            occurrenceEnd: item.occurrenceEnd?.toISOString() ?? null,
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
