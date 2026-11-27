import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

// 動態's rule (what is still current), calendar search and occurrence deletion, against the
// local website database. Fixtures use their own members and are removed afterwards.
const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(dbUrl.hostname));
assert.equal(dbUrl.port, "55433");
delete process.env.MAIL_WORKER_URL;
delete process.env.WEB_PUSH_PRIVATE_KEY;

const { websiteDb } = await import("../src/server/db.server.ts");
const { listBookingNotifications, countUnreadActivity } =
  await import("../src/features/booking/server/booking-notifications.server.ts");
const { searchCalendar } = await import("../src/features/booking/server/calendar-search.server.ts");
const events = await import("../src/features/booking/server/events.server.ts");
const { queueReminders } = await import("../src/features/booking/server/reminders.server.ts");

const db = websiteDb();
const members = [randomUUID(), randomUUID(), randomUUID()];
const [me, other, stranger] = members;
const hour = 3_600_000;
const day = 24 * hour;
const now = new Date();

after(async () => {
  try {
    await db.notificationOutbox.deleteMany({ where: { recipientId: { in: members } } });
    await db.memberEvent.deleteMany({ where: { memberId: { in: members } } });
    await db.bookingParticipant.deleteMany({ where: { memberId: { in: members } } });
    await db.booking.deleteMany({ where: { requesterId: { in: members } } });
    await db.member.deleteMany({ where: { id: { in: members } } });
  } finally {
    await db.$disconnect();
  }
});

const booking = (startsAt, purpose = "Activity fixture", status = "CONFIRMED") =>
  db.booking.create({
    data: {
      id: randomUUID(),
      requestKey: randomUUID(),
      requesterId: other,
      purpose,
      status,
      startsAt,
      endsAt: new Date(startsAt.getTime() + hour),
      timeZone: "Asia/Taipei",
      expiresAt: new Date(startsAt.getTime() - hour),
      ...(status === "CONFIRMED" && { confirmedAt: new Date(startsAt.getTime() - 2 * day) }),
      participants: {
        create: {
          memberId: me,
          invitedById: other,
          response: "ACCEPTED",
          expiresAt: new Date(startsAt.getTime() - hour),
        },
      },
    },
  });
const notice = (data) =>
  db.notificationOutbox.create({
    data: { recipientId: me, dedupeKey: randomUUID(), kind: "CONFIRMED", ...data },
  });
const personal = (title, startsAt, extra = {}) =>
  events.createEvent(me, {
    title,
    startsAt,
    endsAt: new Date(startsAt.getTime() + hour),
    timeZone: "Asia/Taipei",
    allDay: false,
    recurrence: null,
    alerts: [15],
    showAs: "BUSY",
    isPublic: true,
    ...extra,
  });

test("動態 keeps only current notices and the badge counts exactly those", async () => {
  await db.member.createMany({
    data: members.map((id) => ({ id, displayName: `Activity ${id.slice(0, 4)}` })),
  });
  const upcoming = await booking(new Date(now.getTime() + 2 * day));
  const finished = await booking(new Date(now.getTime() - 2 * day));
  const live = await notice({ bookingId: upcoming.id });
  await notice({ bookingId: finished.id, createdAt: new Date(now.getTime() - 3 * day) });
  // Older than the 30-day window, although that meeting is still ahead.
  await notice({ bookingId: upcoming.id, createdAt: new Date(now.getTime() - 31 * day) });

  // A reminder that fired for a past occurrence (the reported "提醒 Test 10/31").
  const past = await personal("Test", new Date(now.getTime() - 3 * day));
  await notice({
    kind: "REMINDER",
    eventId: past.id,
    occurrenceAt: past.startsAt,
    occurrenceEnd: past.endsAt,
    createdAt: new Date(past.startsAt.getTime() - 15 * 60_000),
    readAt: new Date(past.startsAt.getTime()),
  });
  // A reminder for an event that is on now stays; once deleted, it goes.
  const ongoing = await personal("Ongoing", new Date(now.getTime() - 10 * 60_000));
  const reminder = await notice({
    kind: "REMINDER",
    eventId: ongoing.id,
    occurrenceAt: ongoing.startsAt,
    occurrenceEnd: ongoing.endsAt,
    createdAt: new Date(ongoing.startsAt.getTime() - 15 * 60_000),
  });

  const listed = await listBookingNotifications(me, undefined, now);
  assert.deepEqual(
    listed.notifications.map((item) => item.id).sort(),
    [live.id, reminder.id].sort(),
  );
  assert.equal(listed.unreadCount, 2);
  assert.equal(await countUnreadActivity(me, now), 2);
  const shown = listed.notifications.find((item) => item.id === reminder.id);
  assert.equal(shown.reminder.occurrenceEnd, ongoing.endsAt.toISOString());

  await events.deleteEvent(me, ongoing.id);
  const after = await listBookingNotifications(me, undefined, now);
  assert.deepEqual(
    after.notifications.map((item) => item.id),
    [live.id],
    "a deleted event's reminder leaves 動態",
  );
  assert.equal(await countUnreadActivity(me, now), 1);
  assert.deepEqual((await listBookingNotifications(stranger, undefined, now)).notifications, []);
});

test("reminders carry their occurrence end; deleting one occurrence hides its reminder", async () => {
  const soon = new Date(Math.ceil((Date.now() + 10 * 60_000) / 60_000) * 60_000);
  const series = await personal("Weekly sync", soon, {
    recurrence: { freq: "WEEKLY", interval: 1 },
    alerts: [10],
  });
  const at = new Date(soon.getTime() - 10 * 60_000 + 1000);
  assert.equal(await queueReminders(at), 1);
  const row = await db.notificationOutbox.findFirstOrThrow({
    where: { eventId: series.id, kind: "REMINDER" },
  });
  assert.equal(row.occurrenceEnd.getTime(), soon.getTime() + hour);
  const visible = async () =>
    (await listBookingNotifications(me, undefined, at)).notifications.some(
      (item) => item.id === row.id,
    );
  assert.ok(await visible());
  await events.deleteEvent(me, series.id, soon);
  assert.equal(await visible(), false);
});

test("search finds only my own events and meetings, upcoming first", async () => {
  const later = await personal("Lab cleanup", new Date(now.getTime() + 5 * day), {
    alerts: [],
    location: "Room 92A",
  });
  const earlier = await personal("Lab cleanup (old)", new Date(now.getTime() - 5 * day), {
    alerts: [],
  });
  const meeting = await booking(new Date(now.getTime() + day), "Cleanup planning");
  await events.createEvent(stranger, {
    title: "Stranger cleanup",
    startsAt: new Date(now.getTime() + day),
    endsAt: new Date(now.getTime() + day + hour),
    timeZone: "Asia/Taipei",
    allDay: false,
    recurrence: null,
    alerts: [],
    showAs: "BUSY",
    isPublic: true,
  });
  const found = await searchCalendar(me, "cleanup", now);
  assert.deepEqual(
    found.map((item) => item.eventId ?? item.bookingId),
    [meeting.id, later.id, earlier.id],
  );
  assert.equal((await searchCalendar(me, "92a", now))[0].eventId, later.id, "places match");
  assert.ok(!found.some((item) => item.title === "Stranger cleanup"));
  await assert.rejects(searchCalendar(me, "   ", now), (error) => error.code === "INVALID");
  await assert.rejects(
    searchCalendar(me, "x".repeat(61), now),
    (error) => error.code === "INVALID",
  );
});
