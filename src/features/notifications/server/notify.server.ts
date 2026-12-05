import { newId } from "@/server/ids.server";
import { publish } from "@/server/realtime/events.server";
import type { NotificationChannel, Prisma } from "@/generated/prisma/client.js";
import {
  channelEnabled,
  type Channel,
  type Subject,
  type Topic,
} from "@/features/notifications/lib/topic";

/**
 * The one way features send a notification (transactional outbox). Call it inside the
 * same database transaction that changes the business state: it only writes Notification
 * rows and their pending email/push deliveries, never calls an outside service, so a
 * rolled-back change sends nothing and a committed one is delivered by the worker.
 */

export type NotifyInput<Data> = {
  recipients: readonly string[];
  subject: Subject;
  /** Who caused it; they are not notified of their own action. */
  actorId?: string | null;
  /** The actor is named but did nothing themselves (e.g. an invitation that ran out). */
  includeActor?: boolean;
  data: Data;
  /** Idempotency: the stored key is `${dedupeKey}:${recipientId}`, so retries add nothing. */
  dedupeKey: string;
  /** The inbox shows it until then (e.g. the meeting's end). */
  activeUntil?: Date | null;
};

type Tx = Pick<
  Prisma.TransactionClient,
  "notification" | "notificationDelivery" | "notificationPreference" | "realtimeEvent"
>;

const toChannel: Record<NotificationChannel, Channel> = {
  INBOX: "inbox",
  EMAIL: "email",
  PUSH: "push",
};

/** Saved switches for one category, per recipient. */
export async function savedPreferences(tx: Tx, recipients: readonly string[], category: string) {
  const rows = recipients.length
    ? await tx.notificationPreference.findMany({
        where: { memberId: { in: [...recipients] }, category },
        select: { memberId: true, channel: true, enabled: true },
      })
    : [];
  const saved = new Map<string, Partial<Record<Channel, boolean>>>();
  for (const row of rows)
    saved.set(row.memberId, { ...saved.get(row.memberId), [toChannel[row.channel]]: row.enabled });
  return saved;
}

/** Writes the notifications; returns how many were new (duplicates are skipped). */
export async function notify<Data>(
  tx: Tx,
  topic: Topic<Data>,
  input: NotifyInput<NoInfer<Data>>,
): Promise<number> {
  const actorId = input.actorId || null;
  const recipients = [...new Set(input.recipients)].filter(
    (id) => id && (input.includeActor || id !== actorId),
  );
  if (!recipients.length) return 0;
  const data = topic.data.parse(input.data);
  const url = topic.url(input.subject, data);
  const saved = await savedPreferences(tx, recipients, topic.category);
  const now = new Date();
  const planned = recipients.flatMap((recipientId) => {
    const on = (channel: Channel) => channelEnabled(topic, channel, saved.get(recipientId));
    const outside = (["email", "push"] as const).filter(on);
    if (!on("inbox") && !outside.length) return [];
    return [{ recipientId, inbox: on("inbox"), outside }];
  });
  if (!planned.length) return 0;
  const created = await tx.notification.createManyAndReturn({
    data: planned.map((plan) => ({
      id: newId(),
      recipientId: plan.recipientId,
      topic: topic.key,
      category: topic.category,
      subjectType: input.subject.type,
      subjectId: input.subject.id,
      actorId,
      // Validated by the topic's schema: plain JSON (strings, numbers, booleans, null).
      data: data as Prisma.InputJsonValue,
      url,
      dedupeKey: `${input.dedupeKey}:${plan.recipientId}`,
      activeUntil: input.activeUntil ?? null,
      archivedAt: plan.inbox ? null : now,
    })),
    skipDuplicates: true,
    select: { id: true, recipientId: true },
  });
  const deliveries = created.flatMap((row) =>
    planned
      .find((plan) => plan.recipientId === row.recipientId)!
      .outside.map((channel) => ({
        notificationId: row.id,
        channel: channel === "email" ? ("EMAIL" as const) : ("PUSH" as const),
      })),
  );
  if (deliveries.length) await tx.notificationDelivery.createMany({ data: deliveries });
  // Open pages refresh 動態 and the badges after commit.
  const shown = created.filter(
    (row) => planned.find((plan) => plan.recipientId === row.recipientId)?.inbox,
  );
  if (shown.length)
    await publish(tx, {
      kind: "notifications",
      audience: { memberIds: shown.map((row) => row.recipientId) },
      data: { type: "new" },
    });
  return created.length;
}

/**
 * Takes a subject's notifications out of the inbox (e.g. a deleted event's reminders) and
 * stops their pending deliveries.
 */
export async function retireSubject(
  tx: Pick<Prisma.TransactionClient, "notification" | "notificationDelivery" | "realtimeEvent">,
  subject: { type: string; ids: readonly string[] },
  where: Prisma.NotificationWhereInput = {},
) {
  if (!subject.ids.length) return;
  const scope: Prisma.NotificationWhereInput = {
    ...where,
    subjectType: subject.type,
    subjectId: { in: [...subject.ids] },
  };
  const retiring = await tx.notification.findMany({
    where: { ...scope, archivedAt: null },
    select: { recipientId: true },
    distinct: ["recipientId"],
  });
  await tx.notification.updateMany({
    where: { ...scope, archivedAt: null },
    data: { archivedAt: new Date() },
  });
  if (retiring.length)
    await publish(tx, {
      kind: "notifications",
      audience: { memberIds: retiring.map((row) => row.recipientId) },
      data: { type: "read" },
    });
  await tx.notificationDelivery.updateMany({
    where: { state: "PENDING", notification: scope },
    data: { state: "SKIPPED", errorCode: "retired" },
  });
}
