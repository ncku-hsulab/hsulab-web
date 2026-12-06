import { DeliveryState, type DeliveryChannel } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { channelEnabled } from "@/features/notifications/lib/topic";
import { identityStatusSelect, isActiveIdentity } from "@/features/auth/lib/identity-status";
import { isStale, nextAttempt, quietUntil } from "@/features/notifications/lib/schedule";
import { issueActionToken } from "./action-tokens.server";
import { siteAdminIds } from "./admin-recipients.server";
import { adapters, type ChannelAdapter, type DeliveryOutcome } from "./channels.server";
import { renderStored } from "./catalog.server";
import { notify } from "./notify.server";
import { deliveryFailingTopic } from "./system-topics";

// Trusted maintenance worker only. Delivery runs after the business transaction has
// committed (the delivery row is the commitment): claimed with a lease and SKIP LOCKED so
// several workers never send twice, retried with backoff (1, 5, 30, 120 minutes), held back
// by quiet hours, and given up a day after the notification was created.

const lease = 5 * 60_000;

/** Claims due deliveries by pushing their next attempt out (a lease). */
async function claim(now: Date, limit: number) {
  const until = new Date(now.getTime() + lease);
  return websiteDb().$queryRaw<{ id: string }[]>`
    UPDATE "NotificationDelivery" SET "nextAt" = ${until}
    WHERE id IN (
      SELECT id FROM "NotificationDelivery"
      WHERE state = 'PENDING' AND "nextAt" <= ${now}
      ORDER BY "nextAt", id LIMIT ${limit} FOR UPDATE SKIP LOCKED
    ) RETURNING id`;
}

async function load(ids: string[]) {
  return websiteDb().notificationDelivery.findMany({
    where: { id: { in: ids } },
    orderBy: [{ channel: "asc" }, { id: "asc" }],
    include: {
      notification: {
        include: {
          recipient: {
            select: {
              id: true,
              ...identityStatusSelect,
              notificationEmail: true,
              bookingSettings: { select: { timeZone: true } },
              notificationSettings: true,
              notificationPreferences: true,
              pushSubscriptions: {
                select: { id: true, endpoint: true, p256dh: true, auth: true },
              },
            },
          },
        },
      },
    },
  });
}
type Delivery = Awaited<ReturnType<typeof load>>[number];

type Settled =
  | { state: "SENT" }
  | { state: "SKIPPED" | "FAILED"; code: string }
  | { state: "RETRY"; code: string; at: Date }
  | { state: "WAIT"; at: Date };

/** Decides what to do with one delivery; sends it when it is due. */
async function attempt(
  delivery: Delivery,
  now: Date,
  options: { adapters: Record<DeliveryChannel, ChannelAdapter> },
): Promise<Settled> {
  const row = delivery.notification;
  const recipient = row.recipient;
  if (row.activeUntil && row.activeUntil <= now) return { state: "SKIPPED", code: "retired" };
  // Unbound, or Portal reported the account gone: no email or push reaches the old person.
  if (!isActiveIdentity(recipient)) return { state: "SKIPPED", code: "inactive_recipient" };
  if (isStale(row.createdAt, now))
    return delivery.attempts
      ? { state: "FAILED", code: "gave_up" }
      : { state: "SKIPPED", code: "stale" };
  const timeZone = recipient.bookingSettings?.timeZone ?? "Asia/Taipei";
  const actor = row.actorId
    ? await websiteDb().member.findUnique({
        where: { id: row.actorId },
        select: { displayName: true },
      })
    : null;
  const rendered = renderStored(row, {
    recipientId: recipient.id,
    timeZone,
    actorName: actor?.displayName ?? null,
  });
  if (!rendered) return { state: "SKIPPED", code: "unknown_topic" };
  const channel = delivery.channel === "EMAIL" ? "email" : "push";
  // Switched off after it was queued: honour the current choice.
  const saved = Object.fromEntries(
    recipient.notificationPreferences
      .filter((preference) => preference.category === row.category)
      .map((preference) => [preference.channel.toLowerCase(), preference.enabled]),
  );
  if (!channelEnabled(rendered.topic, channel, saved))
    return { state: "SKIPPED", code: "turned_off" };
  const adapter = options.adapters[delivery.channel];
  const settings = recipient.notificationSettings;
  if (adapter.respectsQuietHours && settings?.quietStart != null && settings.quietEnd != null) {
    const until = quietUntil(now, {
      start: settings.quietStart,
      end: settings.quietEnd,
      timeZone: settings.timeZone,
    });
    if (until) return { state: "WAIT", at: until };
  }
  let extras = {};
  const actions = rendered.topic.actions;
  if (delivery.channel === "PUSH" && actions && recipient.pushSubscriptions.length) {
    const context = {
      recipientId: recipient.id,
      subject: { type: row.subjectType, id: row.subjectId },
    };
    const allowed: string[] = [];
    for (const [key, action] of Object.entries(actions))
      if (await action.authorize(context)) allowed.push(key);
    if (allowed.length)
      extras = {
        actions: allowed.map((key) => ({ action: key, title: actions[key]!.title })),
        token: await issueActionToken(row.id, allowed, now),
      };
  }
  const outcome: DeliveryOutcome = await adapter.send(
    { id: recipient.id, email: recipient.notificationEmail, devices: recipient.pushSubscriptions },
    {
      title: rendered.title,
      body: rendered.body,
      text: rendered.text,
      path: row.url,
      url: rendered.url,
      tag: rendered.tag,
    },
    extras,
  );
  if (outcome.status === "sent") return { state: "SENT" };
  if (outcome.status === "gone") return { state: "SKIPPED", code: outcome.code };
  if (outcome.status === "failed") return { state: "FAILED", code: outcome.code };
  const at = nextAttempt(delivery.attempts + 1, row.createdAt, now);
  return at ? { state: "RETRY", code: outcome.code, at } : { state: "FAILED", code: "gave_up" };
}

async function record(delivery: Delivery, settled: Settled, now: Date) {
  const db = websiteDb();
  if (settled.state === "WAIT") {
    // Quiet hours: not an attempt, just later.
    await db.notificationDelivery.update({
      where: { id: delivery.id },
      data: { nextAt: settled.at },
    });
    return;
  }
  const tried = settled.state === "SENT" || settled.state === "RETRY" || settled.state === "FAILED";
  await db.notificationDelivery.update({
    where: { id: delivery.id },
    data: {
      state: settled.state === "RETRY" ? DeliveryState.PENDING : DeliveryState[settled.state],
      attempts: tried ? { increment: 1 } : undefined,
      nextAt: settled.state === "RETRY" ? settled.at : now,
      errorCode: settled.state === "SENT" ? null : settled.code,
      ...(settled.state === "SENT" ? { sentAt: now } : {}),
    },
  });
  if (settled.state === "FAILED" && settled.code === "gave_up") await alertAdmins(delivery, now);
}

/** A delivery that kept failing for a day tells the administrators (once a day per channel). */
async function alertAdmins(delivery: Delivery, now: Date) {
  if (delivery.notification.topic === deliveryFailingTopic.key) return;
  const db = websiteDb();
  const admins = await siteAdminIds(db);
  if (!admins.length) return;
  await notify(db, deliveryFailingTopic, {
    recipients: admins,
    subject: { type: "system", id: "delivery" },
    data: { channel: delivery.channel },
    dedupeKey: `system.delivery_failing:${delivery.channel}:${now.toISOString().slice(0, 10)}`,
  });
}

/**
 * When the earliest pending delivery is due (a retry, quiet hours or a lease running out), or
 * null when nothing is pending. New deliveries wake the worker on their own (WORKER_CHANNEL).
 */
export async function nextDeliveryAt(): Promise<Date | null> {
  const [row] = await websiteDb().$queryRaw<{ at: Date | null }[]>`
    SELECT min("nextAt") AS at FROM "NotificationDelivery" WHERE state = 'PENDING'`;
  return row?.at ?? null;
}

/** One delivery pass over up to `limit` due email and push deliveries. */
export async function deliverNotifications(
  now = new Date(),
  limit = 50,
  options: { adapters: Record<DeliveryChannel, ChannelAdapter> } = { adapters },
) {
  const counts = { email: 0, push: 0 };
  const claimed = await claim(now, limit);
  if (!claimed.length) return counts;
  for (const delivery of await load(claimed.map((row) => row.id))) {
    try {
      await record(delivery, await attempt(delivery, now, options), now);
      counts[delivery.channel === "EMAIL" ? "email" : "push"]++;
    } catch {
      // The lease expires and the delivery is retried; no addresses or content in logs.
      console.error(
        JSON.stringify({ event: `notification.${delivery.channel.toLowerCase()}.error` }),
      );
    }
  }
  return counts;
}
