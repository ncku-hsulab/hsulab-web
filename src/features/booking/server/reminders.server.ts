import { EventStatus, type Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { occurrences } from "@/features/booking/lib/recurrence";
import { notify } from "@/features/notifications/server/notify.server";
import { reminderTopic } from "./booking-topics";
import { allDayAlerts, timedAlerts } from "./events.server";

// Trusted maintenance worker only: turns event alerts that come due into reminder.event
// notifications; the notification worker delivers them like any other.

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
  const due: {
    eventId: string;
    bookingId: string | null;
    occurrenceAt: Date;
    occurrenceEnd: Date;
    recipientId: string;
    minutes: number;
    /** Without the recipient; notify() appends it. */
    dedupeKey: string;
  }[] = [];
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
        minutes,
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

/**
 * The alert that fires next after `now` and no later than `until` (epoch ms), or null. The
 * worker sleeps until then rather than polling.
 */
export function nextReminderAt(event: ReminderEvent, now: Date, until: Date): number | null {
  if (!event.alerts.length || until <= now) return null;
  // Starts whose alerts fire in (now, until]: fireAt = start - minutes.
  const from = new Date(now.getTime() + Math.min(...event.alerts) * 60_000);
  const to = new Date(until.getTime() + Math.max(...event.alerts) * 60_000 + 1);
  let next: number | null = null;
  for (const occurrence of occurrences(event, from, to, 50))
    for (const minutes of event.alerts) {
      const fireAt = occurrence.startsAt.getTime() - minutes * 60_000;
      if (fireAt > now.getTime() && fireAt <= until.getTime() && (next === null || fireAt < next))
        next = fireAt;
    }
  return next;
}

/**
 * Only events that can have an occurrence starting inside the reminder window at `now`, or at
 * any moment up to `until` (the look-ahead for the next alert).
 */
export function reminderEventsWhere(now: Date, until = now): Prisma.MemberEventWhereInput {
  const window = { from: reminderWindow(now).from, to: reminderWindow(until).to };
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

/**
 * Turns event alerts that have come due into reminder notifications (deduplicated). Also
 * returns when the next alert fires within `lookaheadMs`, read in the same query, or null.
 */
export async function queueReminders(now = new Date(), lookaheadMs = 0) {
  const db = websiteDb();
  const until = new Date(now.getTime() + lookaheadMs);
  const where = reminderEventsWhere(now, until);
  let created = 0;
  let nextAt: number | null = null;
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
        title: true,
        location: true,
        allDay: true,
        booking: { select: { purpose: true, location: true } },
      },
    });
    for (const event of events) {
      const next = nextReminderAt(event, now, until);
      if (next !== null && (nextAt === null || next < nextAt)) nextAt = next;
      for (const reminder of dueReminders(event, now))
        created += await notify(db, reminderTopic, {
          recipients: [reminder.recipientId],
          subject: { type: "event", id: reminder.eventId },
          data: {
            title: event.booking?.purpose ?? event.title ?? "行程",
            startsAt: reminder.occurrenceAt.toISOString(),
            endsAt: reminder.occurrenceEnd.toISOString(),
            location: event.booking?.location ?? event.location,
            allDay: event.allDay,
            minutes: reminder.minutes,
            bookingId: reminder.bookingId,
          },
          dedupeKey: reminder.dedupeKey,
          // 動態 keeps a reminder until its occurrence ends.
          activeUntil: reminder.occurrenceEnd,
        });
    }
    if (events.length < reminderPage) return { created, nextAt };
    cursor = events.at(-1)!.id;
  }
}
