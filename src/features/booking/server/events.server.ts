import { randomUUID } from "node:crypto";
import { EventShowAs, EventStatus } from "@/generated/prisma/client.js";
import { calendarChanged } from "./calendar-changed.server";
import { websiteDb } from "@/server/db.server";
import { retireSubject } from "@/features/notifications/server/notify.server";
import {
  formatRecurrence,
  occurrences,
  seriesEnd,
  type Recurrence,
} from "@/features/booking/lib/recurrence";
import { localParts } from "@/features/booking/lib/zoned-time";
import { assertMemberId, assertWindow, BookingError } from "./booking.server";

// Trusted server callers authenticate the member; this module is not an HTTP API.

/** Alert choices (minutes before the start), as in Apple Calendar's menu. */
export const timedAlerts = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080] as const;
/** All-day alerts count from local midnight: −540 is "on the day at 09:00". */
export const allDayAlerts = [-540, 900, 2340, 9540] as const;

export type EventInput = {
  title: string;
  location?: string | null;
  url?: string | null;
  notes?: string | null;
  allDay: boolean;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  recurrence: Recurrence | null;
  alerts: number[];
  showAs: "BUSY" | "FREE";
  /** Others see title and location; otherwise only busy time. */
  isPublic: boolean;
};

const clean = (value: string | null | undefined) => value?.trim() || null;

function validate(input: EventInput) {
  assertWindow(input);
  const span = input.endsAt.getTime() - input.startsAt.getTime();
  const allowed: readonly number[] = input.allDay ? allDayAlerts : timedAlerts;
  if (
    !input.title.trim() ||
    input.title.length > 200 ||
    (input.location?.length ?? 0) > 300 ||
    (input.notes?.length ?? 0) > 4000 ||
    (input.url?.length ?? 0) > 2000 ||
    span > (input.allDay ? 366 : 14) * 86_400_000 ||
    input.alerts.length > 2 ||
    new Set(input.alerts).size !== input.alerts.length ||
    input.alerts.some((minutes) => !allowed.includes(minutes)) ||
    input.startsAt.getTime() < Date.now() - 5 * 365 * 86_400_000 ||
    input.startsAt.getTime() > Date.now() + 5 * 365 * 86_400_000
  )
    throw new BookingError("INVALID");
  if (input.allDay) {
    // All-day events run from local midnight to a later local midnight.
    const start = localParts(input.startsAt, input.timeZone);
    const end = localParts(input.endsAt, input.timeZone);
    if (start.minutes || end.minutes || start.seconds || end.seconds)
      throw new BookingError("INVALID");
  }
  if (input.url) {
    try {
      const url = new URL(input.url);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
        throw new Error();
    } catch {
      throw new BookingError("INVALID");
    }
  }
  if (input.recurrence) {
    const { until, count, interval } = input.recurrence;
    if (
      interval < 1 ||
      interval > 52 ||
      (until && count) ||
      (count !== undefined && (count < 2 || count > 1000)) ||
      (until && until <= input.startsAt)
    )
      throw new BookingError("INVALID");
  }
}

function fields(input: EventInput) {
  const recurrence = input.recurrence ? formatRecurrence(input.recurrence) : null;
  return {
    title: input.title.trim(),
    location: clean(input.location),
    url: clean(input.url),
    notes: clean(input.notes),
    allDay: input.allDay,
    showAs: input.showAs === "FREE" ? EventShowAs.FREE : EventShowAs.BUSY,
    isPublic: input.isPublic,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    timeZone: input.timeZone,
    recurrence,
    recurrenceEnd: recurrence
      ? seriesEnd({
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          timeZone: input.timeZone,
          recurrence,
        })
      : input.endsAt,
    alerts: [...input.alerts].sort((a, b) => a - b),
  };
}

export async function createEvent(memberId: string, input: EventInput) {
  assertMemberId(memberId);
  validate(input);
  const db = websiteDb();
  const count = await db.memberEvent.count({
    where: { memberId, status: EventStatus.CONFIRMED, bookingId: null },
  });
  if (count >= 2000) throw new BookingError("RATE_LIMIT");
  const created = await db.memberEvent.create({
    data: { memberId, icsUid: randomUUID(), ...fields(input) },
  });
  await calendarChanged(db, [memberId]);
  return created;
}

/** Personal events change in full; on a booking event only its own alerts are editable. */
export async function updateEvent(memberId: string, eventId: string, input: EventInput) {
  assertMemberId(memberId);
  const db = websiteDb();
  const event = await db.memberEvent.findFirst({
    where: { id: eventId, memberId, status: EventStatus.CONFIRMED },
  });
  if (!event) throw new BookingError("NOT_FOUND");
  if (event.bookingId) {
    if (
      input.alerts.length > 2 ||
      input.alerts.some((minutes) => !(timedAlerts as readonly number[]).includes(minutes))
    )
      throw new BookingError("INVALID");
    const updated = await db.memberEvent.update({
      where: { id: event.id },
      data: { alerts: [...new Set(input.alerts)].sort((a, b) => a - b) },
    });
    await calendarChanged(db, [memberId]);
    return updated;
  }
  validate(input);
  const next = fields(input);
  // A moved or re-ruled series no longer matches the occurrences deleted before.
  const sameSeries =
    next.recurrence === event.recurrence && next.startsAt.getTime() === event.startsAt.getTime();
  const changed = await db.memberEvent.updateMany({
    where: { id: event.id, updatedAt: event.updatedAt },
    data: { ...next, exdates: sameSeries ? event.exdates : [], sequence: { increment: 1 } },
  });
  if (changed.count !== 1) throw new BookingError("CONFLICT");
  await calendarChanged(db, [memberId]);
  return db.memberEvent.findUniqueOrThrow({ where: { id: event.id } });
}

/**
 * Deletes a personal event. With `occurrence` (an occurrence's start) only that
 * occurrence of a series is removed, as "刪除此活動" does in Apple Calendar.
 */
export async function deleteEvent(memberId: string, eventId: string, occurrence?: Date) {
  assertMemberId(memberId);
  const db = websiteDb();
  const event = await db.memberEvent.findFirst({
    where: { id: eventId, memberId, bookingId: null, status: EventStatus.CONFIRMED },
  });
  if (!event) throw new BookingError("NOT_FOUND");
  if (occurrence && event.recurrence) {
    const exists = occurrences(event, occurrence, new Date(occurrence.getTime() + 1)).some(
      (item) => item.startsAt.getTime() === occurrence.getTime(),
    );
    if (!exists) throw new BookingError("NOT_FOUND");
    await db.$transaction(async (tx) => {
      await tx.memberEvent.update({
        where: { id: event.id },
        data: { exdates: { push: occurrence }, sequence: { increment: 1 } },
      });
      // A reminder for the removed occurrence leaves 動態 and is not delivered late.
      await retireSubject(
        tx,
        { type: "event", ids: [event.id] },
        { data: { path: ["startsAt"], equals: occurrence.toISOString() } },
      );
      await calendarChanged(tx, [memberId]);
    });
    return;
  }
  await db.$transaction(async (tx) => {
    await tx.memberEvent.update({
      where: { id: event.id },
      data: { status: EventStatus.CANCELED, sequence: { increment: 1 } },
    });
    await retireSubject(tx, { type: "event", ids: [event.id] });
    await calendarChanged(tx, [memberId]);
  });
}
