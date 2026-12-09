import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { after, before, test } from "node:test";

// Group meetings, weekly hours, repeats, delivery and the private feed against the local
// website database. Email goes to a fake Mailpit on a random port; nothing leaves the host.
const dbUrl = new URL(process.env.DATABASE_URL);
assert.equal(dbUrl.hostname, "127.0.0.1");
assert.equal(dbUrl.port, testDbPort);
const sent = [];
const mailpit = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    sent.push(JSON.parse(body));
    response.writeHead(200, { "content-type": "application/json" }).end("{}");
  });
});
await new Promise((resolve) => mailpit.listen(0, "127.0.0.1", resolve));
process.env.MAILPIT_URL = `http://127.0.0.1:${mailpit.address().port}`;
delete process.env.MAIL_WORKER_URL;
delete process.env.WEB_PUSH_PRIVATE_KEY;

const { websiteDb } = await import("../src/server/db.server.ts");
const booking = await import("../src/features/booking/server/booking.server.ts");
const settings = await import("../src/features/booking/server/availability-settings.server.ts");
const events = await import("../src/features/booking/server/events.server.ts");
const { listBookableRecipients, peopleCalendars, suggestTimes } =
  await import("../src/features/booking/server/booking-availability.server.ts");
const { deliverNotifications } =
  await import("../src/features/notifications/server/delivery.server.ts");
const { queueReminders } = await import("../src/features/booking/server/reminders.server.ts");
const feed = await import("../src/features/booking/server/calendar-feed.server.ts");
const { saveNotificationPreference, savePushSubscription } =
  await import("../src/features/notifications/server/preferences.server.ts");
const { zonedInstant } = await import("../src/features/booking/lib/zoned-time.ts");

const db = websiteDb();
const ids = Array.from({ length: 6 }, () => randomUUID());
const [organizer, alice, bob, carol, prof, dave] = ids;
const day = 86_400_000;
const hour = 3_600_000;
const base = Math.ceil((Date.now() + 4 * day) / hour) * hour;
const slot = (offsetHours, lengthHours = 1) => ({
  startsAt: new Date(base + offsetHours * hour),
  endsAt: new Date(base + (offsetHours + lengthHours) * hour),
  timeZone: "Asia/Taipei",
});
const request = (participantIds, offsetHours, extra = {}) =>
  booking.requestBooking({
    ...slot(offsetHours),
    requesterId: organizer,
    participantIds,
    expiresAt: new Date(Date.now() + day),
    requestKey: randomUUID(),
    purpose: "Group meeting",
    ...extra,
  });
const rejectsWith = (code) => (error) =>
  error instanceof booking.BookingError && error.code === code;

before(async () => {
  await db.member.createMany({
    data: ids.map((id, index) => ({
      id,
      displayName: `Overhaul ${index}`,
      isListed: true,
      notificationEmail: `member${index}@hsulab.test`,
      // Delivery and the ICS feed run only for profiles bound to a live central account.
      centralIssuer: "https://overhaul-fixture.invalid",
      centralSubject: id,
    })),
  });
});

after(async () => {
  try {
    await db.notification.deleteMany({ where: { recipientId: { in: ids } } });
    await db.memberEvent.deleteMany({ where: { memberId: { in: ids } } });
    await db.bookingParticipant.deleteMany({ where: { memberId: { in: ids } } });
    await db.booking.deleteMany({ where: { requesterId: { in: ids } } });
    await db.member.deleteMany({ where: { id: { in: ids } } });
  } finally {
    await db.$disconnect();
    mailpit.close();
  }
});

test("group meetings: each invitee answers alone, more can be invited, the meeting ends when all leave", async () => {
  const meeting = await request([alice, bob, carol], 1);
  assert.equal(meeting.status, "PENDING");
  assert.equal(await db.bookingParticipant.count({ where: { bookingId: meeting.id } }), 3);
  assert.equal(
    await db.notification.count({
      where: { subjectType: "booking", subjectId: meeting.id, topic: "booking.requested" },
    }),
    3,
  );
  // A decline alone does not end it while others may still accept.
  await booking.declineBooking({ bookingId: meeting.id, memberId: carol });
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: meeting.id } })).status,
    "PENDING",
  );
  const confirmed = await booking.acceptBooking({ bookingId: meeting.id, memberId: alice });
  assert.equal(confirmed.status, "CONFIRMED");
  // Alice and the organizer now hold the event; Bob's invitation is still open.
  assert.deepEqual(
    (await db.memberEvent.findMany({ where: { bookingId: meeting.id, status: "CONFIRMED" } }))
      .map((event) => event.memberId)
      .sort(),
    [alice, organizer].sort(),
  );
  await booking.acceptBooking({ bookingId: meeting.id, memberId: bob });
  assert.equal(
    await db.notification.count({
      where: {
        subjectType: "booking",
        subjectId: meeting.id,
        topic: "booking.responded",
        recipientId: organizer,
      },
    }),
    1,
    "later acceptances tell the organizer",
  );
  // Only the organizer invites; nobody twice; then the newcomer answers on their own.
  await assert.rejects(
    booking.inviteToBooking({ bookingId: meeting.id, memberId: alice, participantIds: [dave] }),
    rejectsWith("FORBIDDEN"),
  );
  await booking.inviteToBooking({
    bookingId: meeting.id,
    memberId: organizer,
    participantIds: [dave, bob],
  });
  assert.equal(await db.bookingParticipant.count({ where: { bookingId: meeting.id } }), 4);
  await booking.acceptBooking({ bookingId: meeting.id, memberId: dave });
  // People leave one by one; the last departure cancels the meeting for the organizer too.
  for (const memberId of [alice, bob])
    assert.equal(
      (await booking.cancelBooking({ bookingId: meeting.id, memberId })).status,
      "CONFIRMED",
    );
  const ended = await booking.cancelBooking({ bookingId: meeting.id, memberId: dave });
  assert.equal(ended.status, "CANCELED");
  assert.equal(
    await db.memberEvent.count({ where: { bookingId: meeting.id, status: "CONFIRMED" } }),
    0,
  );
});

test("working hours and time off are hints; only busy overlap and pausing block bookings", async () => {
  // Professor: weekdays 09:00–12:00 Taipei.
  await settings.saveBookingPolicy(prof, {
    accepting: true,
    timeZone: "Asia/Taipei",
  });
  await settings.saveWeeklyRules(
    prof,
    [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMinute: 540, endMinute: 720 })),
  );
  await assert.rejects(
    settings.saveWeeklyRules(prof, [
      { weekday: 1, startMinute: 540, endMinute: 720 },
      { weekday: 1, startMinute: 600, endMinute: 660 },
    ]),
    rejectsWith("INVALID"),
    "overlapping hours on one day are refused",
  );
  // Find the next weekday at least four days away (so notice/horizon never interfere).
  let date = new Date(Date.now() + 4 * day);
  while (
    [0, 6].includes(new Date(date.toLocaleString("en-US", { timeZone: "Asia/Taipei" })).getDay())
  )
    date = new Date(date.getTime() + day);
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" })
    .format(date)
    .split("-");
  const ymd = { year: +local[0], month: +local[1], day: +local[2] };
  const at = (minutes) => zonedInstant(ymd, minutes, "Asia/Taipei");
  const ask = (start, end) =>
    booking.requestBooking({
      startsAt: at(start),
      endsAt: at(end),
      timeZone: "Asia/Taipei",
      requesterId: organizer,
      participantIds: [prof],
      expiresAt: new Date(Date.now() + day),
      requestKey: randomUUID(),
      category: "PROGRESS",
      purpose: "Office hours",
    });
  const outside = await ask(13 * 60, 14 * 60);
  assert.equal(outside.status, "PENDING", "outside working hours is allowed");
  assert.equal(outside.category, "PROGRESS");
  await booking.withdrawBooking({ bookingId: outside.id, memberId: organizer });
  const ok = await ask(9 * 60, 10 * 60);
  await booking.acceptBooking({ bookingId: ok.id, memberId: prof });
  await assert.rejects(ask(9 * 60 + 15, 10 * 60), rejectsWith("CONFLICT"), "busy overlap blocks");
  const [listed] = await peopleCalendars(organizer, [prof], { startsAt: at(0), endsAt: at(1440) });
  assert.equal(listed.events.length, 1);
  assert.equal(listed.events[0].startsAt, at(9 * 60).toISOString());
  assert.ok(listed.outside.some((range) => range.startsAt === at(12 * 60).toISOString()));
  assert.equal(listed.events[0].shared, true, "the organizer already has this meeting");
  const [seenByOther] = await peopleCalendars(alice, [prof], {
    startsAt: at(0),
    endsAt: at(1440),
  });
  assert.equal(seenByOther.events[0].shared, false);
  const off = await settings.addTimeOff(prof, { startsAt: at(0), endsAt: at(1440), note: "Leave" });
  const [away] = await peopleCalendars(organizer, [prof], { startsAt: at(0), endsAt: at(1440) });
  assert.deepEqual(away.timeOff, [
    { startsAt: at(0).toISOString(), endsAt: at(1440).toISOString() },
  ]);
  assert.deepEqual(away.outside, [], "a day off is not also outside working hours");
  assert.doesNotMatch(JSON.stringify(away), /Leave/, "the note stays private");
  const duringLeave = await ask(11 * 60, 12 * 60);
  assert.equal(duringLeave.status, "PENDING", "time off is a hint, not a busy event");
  await booking.withdrawBooking({ bookingId: duringLeave.id, memberId: organizer });
  await settings.removeTimeOff(prof, off.id);
  await settings.saveBookingPolicy(prof, {
    accepting: false,
    timeZone: "Asia/Taipei",
  });
  await assert.rejects(
    booking.requestBooking({
      ...slot(200),
      requesterId: bob,
      participantIds: [prof],
      expiresAt: new Date(Date.now() + day),
      requestKey: randomUUID(),
      purpose: "Paused",
    }),
    rejectsWith("CONFLICT"),
    "paused members cannot be booked",
  );
});

test("recurring personal events are busy on every occurrence except deleted ones", async () => {
  const weekly = await events.createEvent(dave, {
    title: "Weekly lab meeting",
    ...slot(30),
    allDay: false,
    recurrence: { freq: "WEEKLY", interval: 1, count: 3 },
    alerts: [10],
    showAs: "BUSY",
    location: "Room 101",
    url: "https://example.org/meet",
    notes: "Bring updates",
  });
  assert.equal(weekly.recurrenceEnd.getTime(), slot(30).endsAt.getTime() + 14 * day);
  await assert.rejects(
    request([dave], 30 + 7 * 24),
    rejectsWith("CONFLICT"),
    "the second occurrence is busy",
  );
  await events.deleteEvent(dave, weekly.id, new Date(slot(30).startsAt.getTime() + 7 * day));
  const free = await request([dave], 30 + 7 * 24);
  assert.equal(free.status, "PENDING", "a deleted occurrence frees the time");
  // A "free" event does not block bookings.
  await events.createEvent(dave, {
    title: "Reading",
    ...slot(60),
    allDay: false,
    recurrence: null,
    alerts: [],
    showAs: "FREE",
  });
  assert.equal((await request([dave], 60)).status, "PENDING");
  await assert.rejects(
    events.createEvent(dave, {
      title: "Bad",
      ...slot(70),
      allDay: false,
      recurrence: null,
      alerts: [7],
      showAs: "BUSY",
    }),
    rejectsWith("INVALID"),
    "alerts come from the menu",
  );
});

test("delivery honours preferences, records each channel and queues reminders once", async () => {
  sent.length = 0;
  await saveNotificationPreference(bob, "member", {
    category: "invitation",
    channel: "email",
    enabled: false,
  });
  const meeting = await request([alice, bob], 90);
  await deliverNotifications(new Date(), 200);
  const rows = await db.notification.findMany({
    where: { subjectType: "booking", subjectId: meeting.id },
    include: { deliveries: true },
  });
  const of = (memberId, channel) =>
    rows
      .find((row) => row.recipientId === memberId)
      .deliveries.find((delivery) => delivery.channel === channel)?.state ?? "NONE";
  assert.equal(of(alice, "EMAIL"), "SENT");
  assert.equal(of(bob, "EMAIL"), "NONE", "Bob turned invitation emails off: none queued");
  assert.equal(of(bob, "PUSH"), "SKIPPED", "push stays on, but Bob has no browser");
  assert.equal(of(alice, "PUSH"), "SKIPPED", "no browser subscribed");
  // This pass also delivers earlier tests' notifications: pick the one for this meeting.
  const mail = sent.find(
    (message) =>
      message.To[0].Email === "member1@hsulab.test" &&
      message.Text.includes(`booking=${meeting.id}`),
  );
  assert.ok(mail);
  assert.match(mail.Subject, /^\[HsuLab\] Overhaul 0邀請你參加「Group meeting」$/);
  assert.match(mail.Text, /\/workspace\/calendar\?booking=/);
  assert.doesNotMatch(JSON.stringify(sent), /Bring updates/, "private notes never leave");
  // Old backlog is not sent late.
  const stale = await db.notification.create({
    data: {
      subjectType: "booking",
      subjectId: meeting.id,
      recipientId: alice,
      topic: "booking.confirmed",
      category: "booking",
      url: "/workspace/calendar",
      data: rows[0].data,
      dedupeKey: randomUUID(),
      createdAt: new Date(Date.now() - 2 * day),
      deliveries: { create: { channel: "EMAIL" } },
    },
  });
  await deliverNotifications(new Date(), 200);
  const staleDelivery = await db.notificationDelivery.findFirstOrThrow({
    where: { notificationId: stale.id },
  });
  assert.equal(staleDelivery.state, "SKIPPED");
  assert.equal(staleDelivery.errorCode, "stale");
  // A reminder fires once in its 15-minute window and never twice.
  const soon = new Date(Math.ceil((Date.now() + 10 * 60_000) / 60_000) * 60_000);
  const reminded = await events.createEvent(carol, {
    title: "Seminar",
    startsAt: soon,
    endsAt: new Date(soon.getTime() + hour),
    timeZone: "Asia/Taipei",
    allDay: false,
    recurrence: null,
    alerts: [10, 60],
    showAs: "BUSY",
  });
  const now = new Date(soon.getTime() - 10 * 60_000 + 1000);
  assert.equal((await queueReminders(now)).created, 1, "only the 10-minute alert is due");
  assert.equal((await queueReminders(now)).created, 0, "deduplicated");
  const reminder = await db.notification.findFirstOrThrow({
    where: { subjectType: "event", subjectId: reminded.id, topic: "reminder.event" },
  });
  assert.equal(reminder.data.startsAt, soon.toISOString());
  // Push endpoints are limited to browser push services.
  await assert.rejects(
    savePushSubscription(carol, {
      endpoint: "https://attacker.example/collect",
      p256dh: "B".repeat(87),
      auth: "A".repeat(22),
      label: "x",
    }),
    rejectsWith("INVALID"),
  );
});

test("the private feed serves confirmed events only and stops when revoked", async () => {
  const meeting = await request([alice], 120);
  const pending = await request([bob], 124);
  await booking.acceptBooking({ bookingId: meeting.id, memberId: alice });
  const path = await feed.rotateCalendarFeed(alice);
  const token = path.match(/\/calendar-feed\/(.+)\.ics$/)[1];
  assert.equal((await feed.getCalendarFeed(alice)).path, path, "the owner can see the link again");
  const ics = await feed.calendarFeedIcs(token);
  assert.match(ics, /X-WR-CALNAME:HsuLab 行事曆/);
  // One live meeting; the one Alice left earlier stays listed as CANCELLED for clients.
  assert.ok(ics.includes(meeting.icsUid));
  assert.equal((ics.match(/STATUS:CONFIRMED/g) ?? []).length, 1);
  assert.ok(!ics.includes(pending.icsUid), "pending invitations are never in the feed");
  await booking.cancelBooking({ bookingId: meeting.id, memberId: organizer });
  assert.match(await feed.calendarFeedIcs(token), /STATUS:CANCELLED/, "cancellations propagate");
  const next = await feed.rotateCalendarFeed(alice);
  assert.equal(await feed.calendarFeedIcs(token), null, "rotating revokes the old link");
  await feed.revokeCalendarFeed(alice);
  assert.equal(await feed.calendarFeedIcs(next.match(/\/calendar-feed\/(.+)\.ics$/)[1]), null);
  assert.equal(await feed.calendarFeedIcs("not-a-token"), null);
});

test("a third person sees progress reports with their people, and nothing of other meetings", async () => {
  const secret = { notes: "Secret notes", url: "https://secret.example/meet" };
  const ask = async (category, offset, requesterId = bob) => {
    const created = await request([alice], offset, {
      category,
      purpose: `Subject ${category}`,
      location: `Room ${category}`,
      requesterId,
      ...secret,
    });
    return created;
  };
  const window = slot(900, 10);
  const look = (viewer, people = [alice]) => peopleCalendars(viewer, people, window);

  const progress = await ask("PROGRESS", 900);
  const [pending] = await look(carol);
  assert.equal(pending.events.length, 1);
  assert.equal(pending.events[0].pending, true);
  assert.equal(pending.events[0].shared, false);
  assert.equal(pending.events[0].title, "Subject PROGRESS");
  assert.equal(pending.events[0].meeting.people.length, 1);
  assert.equal((await look(alice, [bob]))[0].events[0].shared, true, "I have the invitation");
  // A pending report holds nothing: another request for the same time still goes through.
  const rival = await ask("PAPER", 900, dave);
  assert.equal(rival.status, "PENDING");
  assert.equal((await look(carol))[0].events.length, 1, "other pending requests stay hidden");

  await booking.acceptBooking({ bookingId: progress.id, memberId: alice });
  const paper = await ask("PAPER", 902);
  await booking.acceptBooking({ bookingId: paper.id, memberId: alice });
  const [seen] = await look(carol);
  assert.deepEqual(
    seen.events.map((event) => [
      event.title,
      event.location,
      event.pending,
      Boolean(event.meeting),
    ]),
    [
      ["Subject PROGRESS", "Room PROGRESS", false, true],
      ["會議", null, false, false],
    ],
  );
  assert.doesNotMatch(JSON.stringify(seen), /Secret notes|secret\.example|PAPER/);

  const declined = await ask("PROGRESS", 904);
  await booking.declineBooking({ bookingId: declined.id, memberId: alice });
  assert.equal((await look(carol))[0].events.length, 2, "a declined report disappears");
  assert.equal((await look(carol, [bob]))[0].events.length, 2);
});

test("the picker leads with featured people, knows recent ones and who is busy; suggestions avoid everyone's busy time", async () => {
  await db.member.update({ where: { id: dave }, data: { featured: true } });
  const now = Date.now();
  const busyUntil = new Date(now + 2 * hour);
  await db.memberEvent.create({
    data: {
      memberId: dave,
      title: "Hidden subject",
      isPublic: false,
      startsAt: new Date(now - hour),
      endsAt: busyUntil,
      timeZone: "Asia/Taipei",
    },
  });
  await settings.addTimeOff(carol, {
    startsAt: new Date(now - hour),
    endsAt: new Date(now + day),
    note: "Private trip",
  });
  const { recipients } = await listBookableRecipients(organizer);
  const find = (id) => recipients.find((person) => person.id === id);
  assert.equal(find(dave).teacher, true);
  assert.ok(
    recipients.findIndex((person) => person.id === dave) <
      recipients.findIndex((person) => !person.teacher),
  );
  assert.deepEqual(find(dave).status, { kind: "busy", until: busyUntil.toISOString() });
  assert.deepEqual(find(carol).status, { kind: "off" });
  assert.notEqual(find(alice).recent, null);
  assert.doesNotMatch(JSON.stringify(recipients), /Hidden subject|Private trip/);

  // The organizer's default meeting length (an hour until set), in whole booking units.
  const defaults = await suggestTimes(organizer, [dave]);
  assert.ok(defaults.every((time) => new Date(time.endsAt) - new Date(time.startsAt) === hour));
  await settings.saveCalendarPreferences(organizer, {
    weekStart: 1,
    defaultMeetingMinutes: 45,
    defaultAlertMinutes: 15,
  });
  const rounded = await suggestTimes(organizer, [dave]);
  assert.ok(
    rounded.every((time) => new Date(time.endsAt) - new Date(time.startsAt) === hour),
    "45 minutes rounds up to two 30-minute units",
  );
  await settings.saveCalendarPreferences(organizer, {
    weekStart: 1,
    defaultMeetingMinutes: 30,
    defaultAlertMinutes: 15,
  });
  const first = await suggestTimes(organizer, [dave]);
  assert.equal(first.length, 3);
  for (const time of first) {
    const local = new Date(new Date(time.startsAt).getTime() + 8 * hour);
    assert.ok(local.getUTCHours() >= 9 && local.getUTCHours() < 18, "default working hours");
    assert.equal(new Date(time.endsAt) - new Date(time.startsAt), hour / 2);
  }
  // The organizer's own calendar counts too.
  await db.memberEvent.create({
    data: {
      memberId: organizer,
      title: "Mine",
      startsAt: new Date(first[0].startsAt),
      endsAt: new Date(first[0].endsAt),
      timeZone: "Asia/Taipei",
    },
  });
  const second = await suggestTimes(organizer, [dave]);
  assert.ok(second[0].startsAt >= first[0].endsAt);
  await settings.saveBookingPolicy(dave, { accepting: false, timeZone: "Asia/Taipei" });
  assert.deepEqual(await suggestTimes(organizer, [dave]), [], "paused people get no suggestions");
  assert.deepEqual(await suggestTimes(organizer, [randomUUID()]), []);
});
