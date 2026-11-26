import { DeliveryState, EventStatus, type Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { categoryOf, notificationText } from "@/features/booking/lib/notification-content";
import { occurrences } from "@/features/booking/lib/recurrence";
import { sendMail } from "./mail.server";
import { defaultPreferences } from "./notification-settings.server";
import { sendPush } from "./push.server";

// Trusted maintenance worker only. Delivery runs after the booking transaction has
// committed (the outbox row is the commitment), retries transient failures with backoff,
// and never sends anything older than a day: a late message is worse than none.

const backoffMinutes = [1, 5, 30, 120];
const staleAfter = 24 * 3_600_000;
const lease = 5 * 60_000;

function linkFor(row: {
  bookingId: string | null;
  eventId: string | null;
  occurrenceAt: Date | null;
}) {
  const origin = process.env.WEBSITE_PUBLIC_ORIGIN || "http://localhost:5173";
  const url = new URL("/workspace/calendar", origin);
  if (row.bookingId) url.searchParams.set("booking", row.bookingId);
  else if (row.eventId) {
    url.searchParams.set("event", row.eventId);
    if (row.occurrenceAt) url.searchParams.set("at", row.occurrenceAt.toISOString());
  }
  return url.toString();
}

/** Turns event alerts that have come due into REMINDER notifications (deduplicated). */
export async function queueReminders(now = new Date()) {
  const db = websiteDb();
  const horizon = new Date(now.getTime() + 8 * 86_400_000);
  const events = await db.memberEvent.findMany({
    where: {
      status: EventStatus.CONFIRMED,
      alerts: { isEmpty: false },
      startsAt: { lt: horizon },
      OR: [
        { recurrence: null, endsAt: { gt: new Date(now.getTime() - 86_400_000) } },
        {
          recurrence: { not: null },
          OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gt: now } }],
        },
      ],
      // A booking reminder only while that meeting is still on.
      AND: [{ OR: [{ bookingId: null }, { booking: { is: { status: "CONFIRMED" } } }] }],
    },
    take: 2000,
  });
  const due: Prisma.NotificationOutboxCreateManyInput[] = [];
  for (const event of events) {
    const span = { from: new Date(now.getTime() - 86_400_000), to: horizon };
    for (const occurrence of occurrences(event, span.from, span.to, 50)) {
      for (const minutes of event.alerts) {
        const fireAt = occurrence.startsAt.getTime() - minutes * 60_000;
        // Due within the last 15 minutes: a worker outage does not replay old alerts.
        if (fireAt > now.getTime() || fireAt <= now.getTime() - 15 * 60_000) continue;
        due.push({
          eventId: event.id,
          bookingId: event.bookingId,
          occurrenceAt: occurrence.startsAt,
          occurrenceEnd: occurrence.endsAt,
          recipientId: event.memberId,
          kind: "REMINDER",
          dedupeKey: `${event.id}:${occurrence.startsAt.getTime()}:reminder:${minutes}`,
        });
      }
    }
  }
  if (!due.length) return 0;
  const created = await db.notificationOutbox.createMany({ data: due, skipDuplicates: true });
  return created.count;
}

type Channel = "email" | "push";

/** Claims due rows for one channel by pushing their next attempt out (a lease). */
async function claim(channel: Channel, now: Date, limit: number) {
  const db = websiteDb();
  const until = new Date(now.getTime() + lease);
  return channel === "email"
    ? db.$queryRaw<{ id: string }[]>`
        UPDATE "NotificationOutbox" SET "emailNextAt" = ${until}
        WHERE id IN (
          SELECT id FROM "NotificationOutbox"
          WHERE "emailState" = 'PENDING' AND "emailNextAt" <= ${now}
          ORDER BY "emailNextAt", id LIMIT ${limit} FOR UPDATE SKIP LOCKED
        ) RETURNING id`
    : db.$queryRaw<{ id: string }[]>`
        UPDATE "NotificationOutbox" SET "pushNextAt" = ${until}
        WHERE id IN (
          SELECT id FROM "NotificationOutbox"
          WHERE "pushState" = 'PENDING' AND "pushNextAt" <= ${now}
          ORDER BY "pushNextAt", id LIMIT ${limit} FOR UPDATE SKIP LOCKED
        ) RETURNING id`;
}

async function loadRows(ids: string[]) {
  return websiteDb().notificationOutbox.findMany({
    where: { id: { in: ids } },
    include: {
      recipient: {
        select: {
          notificationEmail: true,
          notificationPreference: true,
          bookingSettings: { select: { timeZone: true } },
          pushSubscriptions: true,
        },
      },
      booking: true,
      event: { include: { booking: true } },
    },
  });
}
type Row = Awaited<ReturnType<typeof loadRows>>[number];

async function content(row: Row) {
  const actor = row.actorId
    ? await websiteDb().member.findUnique({
        where: { id: row.actorId },
        select: { displayName: true },
      })
    : null;
  const booking = row.booking ?? row.event?.booking ?? null;
  const event = row.event;
  const startsAt = row.occurrenceAt ?? booking?.startsAt ?? event?.startsAt ?? row.createdAt;
  const duration = booking
    ? booking.endsAt.getTime() - booking.startsAt.getTime()
    : event
      ? event.endsAt.getTime() - event.startsAt.getTime()
      : 0;
  const reminderMinutes =
    row.kind === "REMINDER"
      ? Math.round((startsAt.getTime() - row.createdAt.getTime()) / 60_000)
      : undefined;
  return notificationText({
    kind: row.kind,
    organizer: booking?.requesterId === row.recipientId,
    actor: actor?.displayName ?? null,
    response: row.dedupeKey.includes(":left:") ? "left" : "accepted",
    title: booking?.purpose ?? event?.title ?? "行程",
    startsAt,
    endsAt: new Date(startsAt.getTime() + duration),
    location: booking?.location ?? event?.location ?? null,
    timeZone: row.recipient.bookingSettings?.timeZone ?? "Asia/Taipei",
    url: linkFor(row),
    reminderMinutes,
    allDay: event?.allDay ?? false,
  });
}

function wants(row: Row, channel: Channel) {
  const preferences = row.recipient.notificationPreference ?? defaultPreferences;
  const category = categoryOf(row.kind);
  const key =
    `${channel}${category[0]!.toUpperCase()}${category.slice(1)}` as keyof typeof defaultPreferences;
  return preferences[key];
}

function next(attempts: number, now: Date) {
  const minutes = backoffMinutes[attempts - 1];
  return minutes === undefined ? null : new Date(now.getTime() + minutes * 60_000);
}

async function finish(
  row: Row,
  channel: Channel,
  outcome: "sent" | "skipped" | "failed" | "retry",
  now: Date,
) {
  const db = websiteDb();
  const attempts = (channel === "email" ? row.emailAttempts : row.pushAttempts) + 1;
  const retryAt = outcome === "retry" ? next(attempts, now) : null;
  const state =
    outcome === "sent"
      ? DeliveryState.SENT
      : outcome === "skipped"
        ? DeliveryState.SKIPPED
        : outcome === "retry" && retryAt
          ? DeliveryState.PENDING
          : DeliveryState.FAILED;
  await db.notificationOutbox.update({
    where: { id: row.id },
    data:
      channel === "email"
        ? {
            emailState: state,
            emailAttempts: attempts,
            emailNextAt: retryAt ?? now,
            ...(outcome === "sent" ? { sentAt: now } : {}),
          }
        : {
            pushState: state,
            pushAttempts: attempts,
            pushNextAt: retryAt ?? now,
            ...(outcome === "sent" ? { pushSentAt: now } : {}),
          },
  });
}

async function deliverEmail(row: Row, now: Date) {
  const email = row.recipient.notificationEmail;
  if (!wants(row, "email") || !email || now.getTime() - row.createdAt.getTime() > staleAfter)
    return finish(row, "email", "skipped", now);
  const text = await content(row);
  const outcome = await sendMail(email, text.subject, text.text);
  if (outcome.state === "failed" && outcome.code === "not_configured")
    return finish(row, "email", "skipped", now);
  if (outcome.state !== "sent")
    console.error(JSON.stringify({ event: "notification.email.failed", code: outcome.code }));
  return finish(row, "email", outcome.state, now);
}

async function deliverPush(row: Row, now: Date) {
  const devices = row.recipient.pushSubscriptions;
  if (
    !wants(row, "push") ||
    !devices.length ||
    now.getTime() - row.createdAt.getTime() > staleAfter
  )
    return finish(row, "push", "skipped", now);
  const text = await content(row);
  const payload = {
    title: text.title,
    body: text.body,
    url: linkFor(row),
    // One visible notification per booking or occurrence; newer news replaces older.
    tag: row.bookingId ?? `${row.eventId}:${row.occurrenceAt?.getTime() ?? ""}`,
  };
  const db = websiteDb();
  const results = await Promise.all(
    devices.map(async (device) => {
      const result = await sendPush(device, payload);
      if (result === "gone") await db.pushSubscription.deleteMany({ where: { id: device.id } });
      else if (result === "sent")
        await db.pushSubscription.update({
          where: { id: device.id },
          data: { lastSuccessAt: now, failures: 0 },
        });
      else
        await db.pushSubscription.update({
          where: { id: device.id },
          data: { failures: { increment: 1 } },
        });
      return result;
    }),
  );
  const outcome = results.includes("sent")
    ? "sent"
    : results.includes("retry")
      ? "retry"
      : results.every((result) => result === "gone")
        ? "skipped"
        : "failed";
  return finish(row, "push", outcome, now);
}

/** One delivery pass: due reminders, then up to `limit` emails and pushes. */
export async function deliverNotifications(now = new Date(), limit = 25) {
  const reminders = await queueReminders(now);
  const counts = { reminders, email: 0, push: 0 };
  for (const channel of ["email", "push"] as const) {
    const claimed = await claim(channel, now, limit);
    if (!claimed.length) continue;
    const rows = await loadRows(claimed.map((row) => row.id));
    for (const row of rows) {
      try {
        await (channel === "email" ? deliverEmail(row, now) : deliverPush(row, now));
        counts[channel]++;
      } catch {
        // The lease expires and the row is retried; no addresses or content in logs.
        console.error(JSON.stringify({ event: `notification.${channel}.error` }));
      }
    }
  }
  return counts;
}
