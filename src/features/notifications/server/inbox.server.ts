import type { Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { publish } from "@/server/realtime/events.server";
import { isCategory } from "@/features/notifications/lib/topic";
import { renderStored } from "./catalog.server";

// The in-app inbox. Trusted server callers authenticate the recipient first.

/** How long a notification stays in the inbox at most. */
export const inboxDays = 30;
const pageSize = 20;

/**
 * What is still current: the last 30 days, not archived, and not past its subject (a
 * booking notice until the meeting ends, a reminder until its occurrence ends). The unread
 * badge counts exactly what the list can show.
 */
export function inboxWhere(
  memberId: string,
  now: Date,
  category?: string,
): Prisma.NotificationWhereInput {
  return {
    recipientId: memberId,
    archivedAt: null,
    createdAt: { gte: new Date(now.getTime() - inboxDays * 86_400_000) },
    OR: [{ activeUntil: null }, { activeUntil: { gt: now } }],
    ...(category ? { category } : {}),
  };
}

export function countUnread(memberId: string, now = new Date()) {
  return websiteDb().notification.count({ where: { ...inboxWhere(memberId, now), readAt: null } });
}

export type InboxCursor = { id: string; createdAt: string };

export async function listInbox(
  memberId: string,
  options: { before?: InboxCursor; category?: string } = {},
  now = new Date(),
) {
  const category = options.category && isCategory(options.category) ? options.category : undefined;
  const db = websiteDb();
  const before = options.before;
  const [rows, unreadCount, settings] = await Promise.all([
    db.notification.findMany({
      where: {
        AND: [inboxWhere(memberId, now, category)],
        ...(before && {
          OR: [
            { createdAt: { lt: new Date(before.createdAt) } },
            { createdAt: new Date(before.createdAt), id: { lt: before.id } },
          ],
        }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: pageSize + 1,
      include: { deliveries: { select: { channel: true, state: true, sentAt: true } } },
    }),
    countUnread(memberId, now),
    db.bookingSettings.findUnique({ where: { memberId }, select: { timeZone: true } }),
  ]);
  const actorIds = [...new Set(rows.flatMap((row) => (row.actorId ? [row.actorId] : [])))];
  const actors = actorIds.length
    ? await db.member.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, displayName: true },
      })
    : [];
  const items = rows.slice(0, pageSize).flatMap((row) => {
    const actor = actors.find((member) => member.id === row.actorId)?.displayName ?? null;
    const rendered = renderStored(row, {
      recipientId: memberId,
      timeZone: settings?.timeZone ?? "Asia/Taipei",
      actorName: actor,
    });
    if (!rendered) return [];
    const state = (channel: "EMAIL" | "PUSH") =>
      row.deliveries.find((delivery) => delivery.channel === channel)?.state ?? "SKIPPED";
    return [
      {
        id: row.id,
        topic: row.topic,
        category: row.category,
        subject: { type: row.subjectType, id: row.subjectId },
        actorId: row.actorId,
        actor,
        data: row.data,
        title: rendered.title,
        body: rendered.body,
        url: row.url,
        createdAt: row.createdAt.toISOString(),
        readAt: row.readAt?.toISOString() ?? null,
        // In-app read state and outside delivery are independent.
        delivery: row.deliveries.some((delivery) => delivery.sentAt)
          ? ("sent" as const)
          : ("queued" as const),
        channels: { email: state("EMAIL"), push: state("PUSH") },
      },
    ];
  });
  const last = rows.length > pageSize ? rows[pageSize - 1] : undefined;
  return {
    items,
    unreadCount,
    nextCursor: last ? { id: last.id, createdAt: last.createdAt.toISOString() } : null,
  };
}

/** Marks one read; returns the stored time (repeated reads and other tabs agree), or null. */
export async function markRead(memberId: string, id: string) {
  const db = websiteDb();
  const { count } = await db.notification.updateMany({
    where: { id, recipientId: memberId, readAt: null },
    data: { readAt: new Date() },
  });
  if (count) await readElsewhere(memberId);
  const row = await db.notification.findFirst({
    where: { id, recipientId: memberId },
    select: { readAt: true },
  });
  return row ? (row.readAt?.toISOString() ?? null) : undefined;
}

/** The member's other tabs and devices refresh their badges. */
function readElsewhere(memberId: string) {
  return publish(websiteDb(), {
    kind: "notifications",
    audience: { memberIds: [memberId] },
    data: { type: "read" },
  });
}

export async function markAllRead(memberId: string, category?: string) {
  const { count } = await websiteDb().notification.updateMany({
    where: {
      recipientId: memberId,
      readAt: null,
      ...(category && isCategory(category) ? { category } : {}),
    },
    data: { readAt: new Date() },
  });
  if (count) await readElsewhere(memberId);
}
