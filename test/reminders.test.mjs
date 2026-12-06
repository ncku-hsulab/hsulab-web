import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dueReminders,
  nextReminderAt,
  reminderEventsWhere,
  reminderMinutesOf,
  reminderWindow,
} from "../src/features/booking/server/reminders.server.ts";
import { zonedInstant } from "../src/features/booking/lib/zoned-time.ts";

const minute = 60_000;
const day = 1440 * minute;
const now = new Date("2026-11-27T08:00:30.000Z");
const event = (overrides) => ({
  id: "event",
  bookingId: null,
  memberId: "member",
  startsAt: new Date(now.getTime() + 10 * minute),
  endsAt: new Date(now.getTime() + 70 * minute),
  timeZone: "Asia/Taipei",
  recurrence: null,
  exdates: [],
  alerts: [10],
  ...overrides,
});

test("the reminder window covers every alert choice and its grace period", () => {
  const window = reminderWindow(now);
  // All-day "on the day at 09:00" fires 540 minutes after the start; a week ahead is the latest.
  assert.equal(window.from.getTime(), now.getTime() - (15 + 540) * minute);
  assert.equal(window.to.getTime(), now.getTime() + 10080 * minute);
  const where = reminderEventsWhere(now);
  assert.deepEqual(where.startsAt, { lte: window.to });
  assert.deepEqual(where.OR[0], { recurrence: null, startsAt: { gt: window.from } });
  assert.deepEqual(where.OR[1].OR, [
    { recurrenceEnd: null },
    { recurrenceEnd: { gt: window.from } },
  ]);
});

test("single events queue only alerts due within the last 15 minutes", () => {
  const due = dueReminders(event({ alerts: [10, 60] }), now);
  assert.deepEqual(
    due.map((row) => row.dedupeKey),
    [`event:${now.getTime() + 10 * minute}:reminder:10`],
  );
  assert.equal(due[0].recipientId, "member");
  assert.equal(due[0].occurrenceEnd.getTime(), now.getTime() + 70 * minute);
  // Fired 16 minutes ago: an outage does not replay it.
  assert.deepEqual(
    dueReminders(event({ startsAt: new Date(now.getTime() - 6 * minute) }), now),
    [],
  );
  // A week ahead, exactly due now.
  const week = new Date(now.getTime() + 10080 * minute);
  assert.equal(
    dueReminders(
      event({ startsAt: week, endsAt: new Date(week.getTime() + 60 * minute), alerts: [10080] }),
      now,
    ).length,
    1,
  );
});

test("recurring series far from their start find the occurrence in the window", () => {
  // Daily 08:10 UTC since 2022; tomorrow's occurrence is outside the 10-minute alert.
  const first = new Date("2022-01-01T08:10:00.000Z");
  const series = event({
    startsAt: first,
    endsAt: new Date(first.getTime() + 30 * minute),
    timeZone: "UTC",
    recurrence: "FREQ=DAILY",
    exdates: [],
  });
  assert.deepEqual(
    dueReminders(series, now).map((row) => row.occurrenceAt.toISOString()),
    ["2026-11-27T08:10:00.000Z"],
  );
  assert.deepEqual(
    dueReminders({ ...series, exdates: [new Date("2026-11-27T08:10:00.000Z")] }, now),
    [],
    "deleted occurrences are not reminded",
  );
  // An all-day event "on the day at 09:00" (Taipei) fires after its midnight start.
  const today = { year: 2026, month: 11, day: 27 };
  const allDay = event({
    startsAt: zonedInstant(today, 0, "Asia/Taipei"),
    endsAt: zonedInstant({ ...today, day: 28 }, 0, "Asia/Taipei"),
    recurrence: "FREQ=WEEKLY",
    alerts: [-540],
  });
  const at = new Date(zonedInstant(today, 540, "Asia/Taipei").getTime() + 30_000);
  assert.equal(dueReminders(allDay, at).length, 1);
  assert.equal(dueReminders(allDay, new Date(at.getTime() + 7 * day)).length, 1);
});

test("reminder text uses the alert from the dedupe key, not when it was queued", () => {
  assert.equal(reminderMinutesOf(`event:${now.getTime()}:reminder:10`), 10);
  assert.equal(reminderMinutesOf(`event:${now.getTime()}:reminder:-540`), -540);
  assert.equal(reminderMinutesOf("booking:requested:member"), undefined);
});

test("the worker learns when the next alert fires within its look-ahead", () => {
  const until = new Date(now.getTime() + 75_000);
  // Starts in 10 min 30 s: the 10-minute alert fires in 30 s; the 60-minute one has passed.
  const soon = event({ startsAt: new Date(now.getTime() + 10.5 * minute), alerts: [60, 10] });
  assert.equal(nextReminderAt(soon, now, until), now.getTime() + 30_000);
  assert.equal(nextReminderAt(event(), now, until), null, "due now is not next");
  assert.equal(
    nextReminderAt(event({ startsAt: new Date(now.getTime() + 20 * minute) }), now, until),
    null,
    "beyond the look-ahead",
  );
  // A daily series: tomorrow's 08:01 UTC occurrence is a day away, today's fires in 30 s.
  const first = new Date("2022-01-01T08:11:00.000Z");
  const series = event({
    startsAt: first,
    endsAt: new Date(first.getTime() + 30 * minute),
    timeZone: "UTC",
    recurrence: "FREQ=DAILY",
  });
  assert.equal(nextReminderAt(series, now, until), Date.parse("2026-11-27T08:01:00.000Z"));
  // The query covers starts up to the look-ahead's own window.
  assert.deepEqual(reminderEventsWhere(now, until).startsAt, { lte: reminderWindow(until).to });
});
