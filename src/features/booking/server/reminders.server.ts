import { EventStatus, type Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { occurrences } from "@/features/booking/lib/recurrence";
import { allDayAlerts, timedAlerts } from "./events.server";

// Trusted maintenance worker only: turns event alerts that come due into REMINDER rows in
// the notification outbox; delivery.server sends them like any other notification.

/** A due alert is queued at most this long after it should have fired. */
const reminderGrace = 15 * 60_000;
const reminderPage = 500;
const alertMinutes = [...timedAlerts, ...allDayAlerts];
const earliestAlert = Math.min(...alertMinutes);
const latestAlert = Math.max(...alertMinutes);

/**
 * Occurrence starts that can have an alert due in (now - grace, now]: an alert fires
 * `minutes` before the start, and all-day alerts may fire after it (negative minutes).
 */
export function reminderWindow(now: Date) {
  return {
    from: new Date(now.getTime() - reminderGrace + earliestAlert * 60_000),
    to: new Date(now.getTime() + latestAlert * 60_000),
  };
}

type ReminderEvent = {
  id: string;
  bookingId: string | null;
  memberId: string;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  recurrence: string | null;
  exdates: Date[];
  alerts: number[];
};

/** The reminders one event has due at `now`; the dedupe key makes queueing idempotent. */
export function dueReminders(event: ReminderEvent, now: Date) {
  const window = reminderWindow(now);
  const due: Prisma.NotificationOutboxCreateManyInput[] = [];
  // Overlap with [from, to] (inclusive end) yields every start that can still be due.
  const to = new Date(window.to.getTime() + 1);
  for (const occurrence of occurrences(event, window.from, to, 50)) {
    for (const minutes of event.alerts) {
      const fireAt = occurrence.startsAt.getTime() - minutes * 60_000;
      // Due within the grace period: a worker outage does not replay old alerts.
      if (fireAt > now.getTime() || fireAt <= now.getTime() - reminderGrace) continue;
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
  return due;
}

/** The alert (minutes before the start) a REMINDER row announces, from its dedupe key. */
export function reminderMinutesOf(dedupeKey: string): number | undefined {
  const match = /:reminder:(-?\d+)$/.exec(dedupeKey);
  return match ? Number(match[1]) : undefined;
}

/** Only events that can have an occurrence starting inside the reminder window. */
export function reminderEventsWhere(now: Date): Prisma.MemberEventWhereInput {
  const window = reminderWindow(now);
  return {
    status: EventStatus.CONFIRMED,
    alerts: { isEmpty: false },
    startsAt: { lte: window.to },
    OR: [
      { recurrence: null, startsAt: { gt: window.from } },
      {
        recurrence: { not: null },
        // recurrenceEnd is when the last occurrence ends, never before it starts.
        OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gt: window.from } }],
      },
    ],
    // A booking reminder only while that meeting is still on.
    AND: [{ OR: [{ bookingId: null }, { booking: { is: { status: "CONFIRMED" } } }] }],
  };
}

/** Turns event alerts that have come due into REMINDER notifications (deduplicated). */
export async function queueReminders(now = new Date()) {
  const db = websiteDb();
  const where = reminderEventsWhere(now);
  let created = 0;
  let cursor: string | undefined;
  // Keyset pages in id order: every matching event is visited, none twice.
  for (;;) {
    const events = await db.memberEvent.findMany({
      where: cursor ? { AND: [where, { id: { gt: cursor } }] } : where,
      orderBy: { id: "asc" },
      take: reminderPage,
      select: {
        id: true,
        bookingId: true,
        memberId: true,
        startsAt: true,
        endsAt: true,
        timeZone: true,
        recurrence: true,
        exdates: true,
        alerts: true,
      },
    });
    const due = events.flatMap((event) => dueReminders(event, now));
    if (due.length)
      created += (await db.notificationOutbox.createMany({ data: due, skipDuplicates: true }))
        .count;
    if (events.length < reminderPage) return created;
    cursor = events.at(-1)!.id;
  }
}
