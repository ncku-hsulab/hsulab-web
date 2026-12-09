import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import {
  BookingError,
  acceptBooking,
  cancelBooking,
  declineBooking,
  listBookingHistory,
  inviteToBooking,
  requestBooking,
  withdrawBooking,
} from "../src/features/booking/server/booking.server.ts";
import { saveBookingPolicy } from "../src/features/booking/server/availability-settings.server.ts";
import { createEvent, deleteEvent } from "../src/features/booking/server/events.server.ts";
import {
  peopleCalendars,
  listBookableRecipients as listBookable,
} from "../src/features/booking/server/booking-availability.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run explicitly with: node --import tsx --test test/booking.integration.mjs
// This test uses the website's local database and removes only its own fixture rows.
const dbUrl = new URL(process.env.DATABASE_URL);
assert.equal(dbUrl.hostname, "127.0.0.1");
assert.equal(dbUrl.port, testDbPort);
const db = websiteDb();
const members = Array.from({ length: 11 }, () => randomUUID());
const [
  requesterA,
  requesterB,
  recipient,
  stranger,
  requesterC,
  viewer,
  bookable,
  tailBookable,
  openMember,
  openRequester,
  openOther,
] = members;
const day = 24 * 60 * 60 * 1000;
const hour = 60 * 60 * 1000;
const base = Date.now() + 3 * day;
const windowA = {
  startsAt: new Date(base),
  endsAt: new Date(base + hour),
  timeZone: "Asia/Taipei",
  purpose: "Research discussion",
};
const windowB = {
  startsAt: new Date(base + 2 * hour),
  endsAt: new Date(base + 3 * hour),
  timeZone: "Asia/Taipei",
  purpose: "Project meeting",
};
const expiresAt = new Date(Date.now() + day);
const listBookableRecipients = async (...args) => (await listBookable(...args)).recipients;
const personal = (input) =>
  createEvent(input.memberId, {
    title: input.title,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    timeZone: input.timeZone,
    allDay: false,
    recurrence: null,
    alerts: [],
    showAs: "BUSY",
    isPublic: input.isPublic ?? true,
  });

before(async () => {
  await db.member.createMany({
    data: members.map((id) => ({ id, displayName: "Local booking test", isListed: false })),
  });
});

after(async () => {
  try {
    await db.notification.deleteMany({ where: { recipientId: { in: members } } });
    await db.memberEvent.deleteMany({ where: { memberId: { in: members } } });
    await db.bookingParticipant.deleteMany({ where: { memberId: { in: members } } });
    await db.booking.deleteMany({ where: { requesterId: { in: members } } });
    await db.member.deleteMany({ where: { id: { in: members } } });
  } finally {
    await db.$disconnect();
  }
});

test("pending, confirmation, and cancellation are atomic and idempotent", async () => {
  const input = {
    ...windowA,
    requesterId: requesterA,
    participantIds: [recipient],
    expiresAt,
    requestKey: randomUUID(),
  };
  await assert.rejects(
    requestBooking({ ...input, requesterId: recipient }),
    (error) => error instanceof BookingError && error.code === "INVALID",
  );
  const pending = await requestBooking(input);
  assert.equal(pending.status, "PENDING");
  assert.equal(await db.memberEvent.count({ where: { bookingId: pending.id } }), 0);
  assert.deepEqual(
    (
      await db.notification.findMany({ where: { subjectType: "booking", subjectId: pending.id } })
    ).map((row) => row.topic),
    ["booking.requested"],
  );
  assert.equal((await requestBooking(input)).id, pending.id);
  assert.equal(pending.category, "MEETING");
  await assert.rejects(
    requestBooking({ ...input, category: "PROGRESS" }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
    "a replay with another category is a different request",
  );
  assert.equal(
    (await requestBooking({ ...input, expiresAt: new Date(expiresAt.getTime() - 1000) })).id,
    pending.id,
  );
  assert.equal(
    await db.notification.count({ where: { subjectType: "booking", subjectId: pending.id } }),
    1,
  );
  await assert.rejects(
    requestBooking({ ...input, endsAt: new Date(input.endsAt.getTime() - 1000) }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  await assert.rejects(
    acceptBooking({ bookingId: pending.id, memberId: stranger }),
    (error) => error instanceof BookingError && error.code === "FORBIDDEN",
  );

  const confirmed = await acceptBooking({ bookingId: pending.id, memberId: recipient });
  assert.equal(confirmed.status, "CONFIRMED");
  assert.equal(
    await db.memberEvent.count({ where: { bookingId: pending.id, status: "CONFIRMED" } }),
    2,
  );
  assert.equal(
    await db.notification.count({
      where: { subjectType: "booking", subjectId: pending.id, topic: "booking.confirmed" },
    }),
    2,
  );
  assert.equal(
    (await acceptBooking({ bookingId: pending.id, memberId: recipient })).id,
    pending.id,
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: pending.id } }), 2);

  const canceled = await cancelBooking({ bookingId: pending.id, memberId: requesterA });
  assert.equal(canceled.status, "CANCELED");
  assert.equal(
    await db.memberEvent.count({ where: { bookingId: pending.id, status: "CANCELED" } }),
    2,
  );
  assert.equal(
    await db.notification.count({
      where: { subjectType: "booking", subjectId: pending.id, topic: "booking.canceled" },
    }),
    1,
  );
  assert.equal(
    (await cancelBooking({ bookingId: pending.id, memberId: recipient })).id,
    pending.id,
  );
  assert.equal(
    await db.notification.count({
      where: { subjectType: "booking", subjectId: pending.id, topic: "booking.canceled" },
    }),
    1,
  );
});

test("concurrent overlapping acceptance confirms at most one booking", async () => {
  const first = await requestBooking({
    ...windowB,
    requesterId: requesterA,
    participantIds: [recipient],
    expiresAt,
    requestKey: randomUUID(),
  });
  const second = await requestBooking({
    ...windowB,
    requesterId: requesterB,
    participantIds: [recipient],
    expiresAt,
    requestKey: randomUUID(),
  });
  const results = await Promise.allSettled([
    acceptBooking({ bookingId: first.id, memberId: recipient }),
    acceptBooking({ bookingId: second.id, memberId: recipient }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.ok(rejected);
  assert.ok(rejected.reason instanceof BookingError);
  assert.equal(rejected.reason.code, "CONFLICT");
  const bookings = await db.booking.findMany({ where: { id: { in: [first.id, second.id] } } });
  assert.deepEqual(bookings.map((booking) => booking.status).sort(), ["CONFIRMED", "PENDING"]);
  assert.equal(
    await db.memberEvent.count({ where: { bookingId: { in: [first.id, second.id] } } }),
    2,
  );
  assert.equal(
    await db.notification.count({
      where: {
        subjectType: "booking",
        subjectId: { in: [first.id, second.id] },
        topic: "booking.confirmed",
      },
    }),
    2,
  );
});

test("expired, declined, and withdrawn requests never become events", async () => {
  const input = {
    startsAt: new Date(base + 4 * hour),
    endsAt: new Date(base + 4.5 * hour),
    timeZone: "Asia/Taipei",
    purpose: "Research discussion",
    requesterId: requesterB,
    participantIds: [recipient],
    expiresAt,
    requestKey: randomUUID(),
  };
  await assert.rejects(
    requestBooking({ ...input, timeZone: "not/a-time-zone" }),
    (error) => error instanceof BookingError && error.code === "INVALID",
  );
  const pending = await requestBooking(input);
  await assert.rejects(
    declineBooking({ bookingId: pending.id, memberId: stranger }),
    (error) => error instanceof BookingError && error.code === "FORBIDDEN",
  );
  // Each invitation carries its own deadline; the booking keeps the first one.
  await db.booking.update({
    where: { id: pending.id },
    data: { expiresAt: new Date(Date.now() - hour) },
  });
  await db.bookingParticipant.updateMany({
    where: { bookingId: pending.id },
    data: { expiresAt: new Date(Date.now() - hour) },
  });
  await assert.rejects(
    acceptBooking({ bookingId: pending.id, memberId: recipient }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: pending.id } })).status,
    "PENDING",
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: pending.id } }), 0);
  assert.equal(
    await db.notification.count({
      where: { subjectType: "booking", subjectId: pending.id, topic: "booking.confirmed" },
    }),
    0,
  );
  await assert.rejects(
    declineBooking({ bookingId: pending.id, memberId: recipient }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: pending.id } }), 0);

  const decisionInput = {
    ...input,
    requesterId: requesterC,
    startsAt: new Date(base + 4.25 * hour),
    endsAt: new Date(base + 4.5 * hour),
    expiresAt: new Date(Date.now() + day),
  };
  const declined = await requestBooking({ ...decisionInput, requestKey: randomUUID() });
  await assert.rejects(
    cancelBooking({ bookingId: declined.id, memberId: requesterC }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  assert.equal(
    (await declineBooking({ bookingId: declined.id, memberId: recipient })).status,
    "DECLINED",
  );
  assert.equal(
    (await declineBooking({ bookingId: declined.id, memberId: recipient })).status,
    "DECLINED",
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: declined.id } }), 0);
  assert.deepEqual(
    (
      await db.notification.findMany({
        where: { subjectType: "booking", subjectId: declined.id, topic: "booking.declined" },
      })
    ).map((row) => row.recipientId),
    [requesterC],
  );
  await assert.rejects(
    withdrawBooking({ bookingId: declined.id, memberId: requesterC }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );

  const withdrawn = await requestBooking({
    ...decisionInput,
    startsAt: new Date(base + 4.5 * hour),
    endsAt: new Date(base + 4.75 * hour),
    requestKey: randomUUID(),
  });
  assert.equal(
    (await withdrawBooking({ bookingId: withdrawn.id, memberId: requesterC })).status,
    "WITHDRAWN",
  );
  assert.equal(
    (await withdrawBooking({ bookingId: withdrawn.id, memberId: requesterC })).status,
    "WITHDRAWN",
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: withdrawn.id } }), 0);
  assert.deepEqual(
    (
      await db.notification.findMany({
        where: { subjectType: "booking", subjectId: withdrawn.id, topic: "booking.withdrawn" },
      })
    ).map((row) => row.recipientId),
    [recipient],
  );
  await assert.rejects(
    declineBooking({ bookingId: withdrawn.id, memberId: recipient }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  const recipientHistory = await listBookingHistory(recipient, new Date());
  for (const [bookingId, status] of [
    [pending.id, "EXPIRED"],
    [declined.id, "DECLINED"],
    [withdrawn.id, "WITHDRAWN"],
  ]) {
    assert.equal(recipientHistory.find((entry) => entry.id === bookingId)?.status, status);
  }
  const requesterHistory = await listBookingHistory(requesterC, new Date());
  assert.deepEqual(requesterHistory.map((entry) => entry.status).sort(), ["DECLINED", "WITHDRAWN"]);
  assert.deepEqual(await listBookingHistory(stranger, new Date()), []);
});

test("an existing confirmed calendar event blocks acceptance", async () => {
  const pending = await requestBooking({
    startsAt: new Date(base + 3.75 * hour),
    endsAt: new Date(base + 4.25 * hour),
    timeZone: "Asia/Taipei",
    purpose: "Research discussion",
    requesterId: requesterA,
    participantIds: [recipient],
    expiresAt,
    requestKey: randomUUID(),
  });
  await db.memberEvent.create({
    data: {
      memberId: recipient,
      startsAt: new Date(base + 3.5 * hour),
      endsAt: new Date(base + 4 * hour),
      timeZone: "Asia/Taipei",
    },
  });
  await assert.rejects(
    requestBooking({
      startsAt: pending.startsAt,
      endsAt: pending.endsAt,
      timeZone: pending.timeZone,
      purpose: "Another overlapping request",
      requesterId: requesterB,
      participantIds: [recipient],
      expiresAt,
      requestKey: randomUUID(),
    }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  await assert.rejects(
    acceptBooking({ bookingId: pending.id, memberId: recipient }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: pending.id } })).status,
    "PENDING",
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: pending.id } }), 0);
  assert.equal(
    await db.notification.count({
      where: { subjectType: "booking", subjectId: pending.id, topic: "booking.confirmed" },
    }),
    0,
  );
});

test("concurrent replay of one request key creates only one request", async () => {
  const input = {
    startsAt: new Date(base + 4.5 * hour),
    endsAt: new Date(base + 4.75 * hour),
    timeZone: "Asia/Taipei",
    purpose: "Research discussion",
    requesterId: requesterB,
    participantIds: [recipient],
    expiresAt,
    requestKey: randomUUID(),
  };
  const [first, replay] = await Promise.all([requestBooking(input), requestBooking(input)]);
  assert.equal(first.id, replay.id);
  assert.equal(await db.booking.count({ where: { requestKey: input.requestKey } }), 1);
  assert.equal(
    await db.notification.count({
      where: { subjectType: "booking", subjectId: first.id, topic: "booking.requested" },
    }),
    1,
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: first.id } }), 0);
});

test("a requester cannot repeatedly notify the same member beyond the daily limit", async () => {
  const input = {
    ...windowA,
    requesterId: stranger,
    participantIds: [recipient],
    expiresAt,
  };
  for (let index = 0; index < 3; index++)
    await requestBooking({ ...input, requestKey: randomUUID() });
  await assert.rejects(
    requestBooking({ ...input, requestKey: randomUUID() }),
    (error) => error instanceof BookingError && error.code === "RATE_LIMIT",
  );
  assert.equal(await db.booking.count({ where: { requesterId: stranger } }), 3);
});

test("personal events are private, may overlap, and are deletable only by their owner", async () => {
  const input = {
    memberId: recipient,
    title: "Private research work",
    startsAt: new Date(base + 1.25 * hour),
    endsAt: new Date(base + 1.75 * hour),
    timeZone: "Asia/Taipei",
  };
  const event = await personal(input);
  assert.equal(event.title, input.title);
  assert.equal(event.bookingId, null);
  assert.equal(event.isPublic, true, "new personal events default to public");
  // As in Apple Calendar, personal events can overlap; only bookings are exclusive.
  const overlapping = await personal({ ...input, title: "Overlapping work" });
  await deleteEvent(recipient, overlapping.id);
  await assert.rejects(
    deleteEvent(stranger, event.id),
    (error) => error instanceof BookingError && error.code === "NOT_FOUND",
  );
  await deleteEvent(recipient, event.id);
  assert.equal(
    (await db.memberEvent.findUniqueOrThrow({ where: { id: event.id } })).status,
    "CANCELED",
  );
});

test("linked unlisted members are bookable without exposing private event details", async () => {
  await db.member.update({
    where: { id: bookable },
    data: { isListed: false, centralIssuer: "https://identity.example", centralSubject: bookable },
  });
  const window = { startsAt: new Date(base + 6 * hour), endsAt: new Date(base + 9 * hour) };
  for (const [index, isPublic] of [false, true].entries()) {
    await db.memberEvent.create({
      data: {
        memberId: bookable,
        title: isPublic ? "Public seminar" : "Private recipient work",
        location: isPublic ? "Lab" : "Private room",
        notes: "Never disclose notes",
        url: "https://private.example/meet",
        isPublic,
        startsAt: new Date(base + (6 + index) * hour),
        endsAt: new Date(base + (6.5 + index) * hour),
        timeZone: "Asia/Taipei",
      },
    });
  }
  const recipients = await listBookableRecipients(viewer);
  assert.ok(recipients.some((entry) => entry.id === bookable));
  assert.equal((await db.member.findUniqueOrThrow({ where: { id: bookable } })).isListed, false);
  assert.ok(
    !recipients.some((entry) => entry.id === recipient),
    "unlisted members without a linked identity stay hidden",
  );
  const [overlay] = await peopleCalendars(viewer, [bookable], window);
  assert.equal(overlay.events.length, 2);
  assert.deepEqual(
    overlay.events.map((event) => [event.title, event.location]),
    [
      [null, null],
      ["Public seminar", "Lab"],
    ],
  );
  assert.doesNotMatch(
    JSON.stringify(overlay),
    /Private recipient work|Private room|Never disclose notes|private.example/,
  );
  assert.deepEqual(await peopleCalendars(viewer, [recipient], window), []);
  const booking = await requestBooking({
    requesterId: viewer,
    participantIds: [tailBookable],
    startsAt: new Date(base + 50 * hour),
    endsAt: new Date(base + 51 * hour),
    timeZone: "Asia/Taipei",
    expiresAt,
    purpose: "Internal invitation",
    requestKey: randomUUID(),
  });
  await inviteToBooking({ bookingId: booking.id, memberId: viewer, participantIds: [bookable] });
  assert.ok(
    await db.bookingParticipant.findUnique({
      where: { bookingId_memberId: { bookingId: booking.id, memberId: bookable } },
    }),
  );
  await assert.rejects(
    inviteToBooking({ bookingId: booking.id, memberId: viewer, participantIds: [stranger] }),
    (error) => error instanceof BookingError && error.code === "NOT_FOUND",
  );
});

test("free slots outside working hours can be requested and accepted; pausing still blocks", async () => {
  await db.member.update({ where: { id: openMember }, data: { isListed: true } });
  await saveBookingPolicy(openMember, { accepting: true, timeZone: "Asia/Taipei" });
  await db.availabilityRule.createMany({
    data: Array.from({ length: 7 }, (_, weekday) => ({
      memberId: openMember,
      weekday,
      startMinute: 540,
      endMinute: 600,
    })),
  });
  const startsAt = new Date(Math.floor((base + 30 * hour) / day) * day + 15 * hour);
  const input = {
    startsAt,
    endsAt: new Date(startsAt.getTime() + hour),
    timeZone: "Asia/Taipei",
    requesterId: openRequester,
    participantIds: [openMember],
    expiresAt,
    purpose: "Outside working hours",
    requestKey: randomUUID(),
  };
  const [overlay] = await peopleCalendars(openRequester, [openMember], input);
  assert.deepEqual(overlay.outside, [
    { startsAt: input.startsAt.toISOString(), endsAt: input.endsAt.toISOString() },
  ]);
  const pending = await requestBooking(input);
  assert.equal(
    (await acceptBooking({ bookingId: pending.id, memberId: openMember })).status,
    "CONFIRMED",
  );
  await assert.rejects(
    requestBooking({ ...input, requesterId: openOther, requestKey: randomUUID() }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  await saveBookingPolicy(openMember, { accepting: false, timeZone: "Asia/Taipei" });
  await assert.rejects(
    requestBooking({
      ...input,
      startsAt: new Date(startsAt.getTime() + 2 * hour),
      endsAt: new Date(startsAt.getTime() + 3 * hour),
      requestKey: randomUUID(),
    }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
});
