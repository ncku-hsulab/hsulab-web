import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import {
  BookingError,
  acceptBooking,
  cancelBooking,
  declineBooking,
  getBookingIcs,
  listBookingHistory,
  requestBooking,
  withdrawBooking,
} from "../src/features/booking/server/booking.server.ts";
import { addAvailability } from "../src/features/booking/server/availability-settings.server.ts";
import { createEvent, deleteEvent } from "../src/features/booking/server/events.server.ts";
import { listBookableRecipients as listBookable } from "../src/features/booking/server/booking-availability.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run explicitly with: node --import tsx --test test/booking.integration.mjs
// This test uses the website's local database and removes only its own fixture rows.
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
const availability = {
  memberId: recipient,
  startsAt: new Date(base - hour),
  endsAt: new Date(base + 5 * hour),
  timeZone: "Asia/Taipei",
};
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
  });

before(async () => {
  await db.member.createMany({
    data: members.map((id) => ({ id, displayName: "Local booking test", isListed: false })),
  });
  await addAvailability(availability);
});

after(async () => {
  try {
    await db.notificationOutbox.deleteMany({ where: { recipientId: { in: members } } });
    await db.memberEvent.deleteMany({ where: { memberId: { in: members } } });
    await db.bookingParticipant.deleteMany({ where: { memberId: { in: members } } });
    await db.booking.deleteMany({ where: { requesterId: { in: members } } });
    await db.memberAvailability.deleteMany({ where: { memberId: { in: members } } });
    await db.member.deleteMany({ where: { id: { in: members } } });
  } finally {
    await db.$disconnect();
  }
});

test("pending, confirmation, ICS, and cancellation are atomic and idempotent", async () => {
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
    (await db.notificationOutbox.findMany({ where: { bookingId: pending.id } })).map(
      (row) => row.kind,
    ),
    ["REQUESTED"],
  );
  await assert.rejects(
    getBookingIcs({ bookingId: pending.id, memberId: requesterA }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  assert.equal((await requestBooking(input)).id, pending.id);
  assert.equal(
    (await requestBooking({ ...input, expiresAt: new Date(expiresAt.getTime() - 1000) })).id,
    pending.id,
  );
  assert.equal(await db.notificationOutbox.count({ where: { bookingId: pending.id } }), 1);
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
    await db.notificationOutbox.count({ where: { bookingId: pending.id, kind: "CONFIRMED" } }),
    2,
  );
  assert.equal(
    (await acceptBooking({ bookingId: pending.id, memberId: recipient })).id,
    pending.id,
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: pending.id } }), 2);

  const ics = await getBookingIcs({ bookingId: pending.id, memberId: requesterA });
  assert.match(ics, new RegExp(`UID:urn:uuid:${confirmed.icsUid}`));
  assert.ok(
    ics.includes(
      `DTSTART:${windowA.startsAt
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}Z$/, "Z")}`,
    ),
  );
  assert.ok(ics.includes("STATUS:CONFIRMED\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal(ics, await getBookingIcs({ bookingId: pending.id, memberId: recipient }));
  assert.match(ics, /SUMMARY:Research discussion/);
  await assert.rejects(
    getBookingIcs({ bookingId: pending.id, memberId: stranger }),
    (error) => error instanceof BookingError && error.code === "NOT_FOUND",
  );
  await assert.rejects(
    getBookingIcs({ bookingId: randomUUID(), memberId: stranger }),
    (error) => error instanceof BookingError && error.code === "NOT_FOUND",
  );

  const canceled = await cancelBooking({ bookingId: pending.id, memberId: requesterA });
  assert.equal(canceled.status, "CANCELED");
  assert.equal(
    await db.memberEvent.count({ where: { bookingId: pending.id, status: "CANCELED" } }),
    2,
  );
  assert.equal(
    await db.notificationOutbox.count({ where: { bookingId: pending.id, kind: "CANCELED" } }),
    1,
  );
  assert.equal(
    (await cancelBooking({ bookingId: pending.id, memberId: recipient })).id,
    pending.id,
  );
  assert.equal(
    await db.notificationOutbox.count({ where: { bookingId: pending.id, kind: "CANCELED" } }),
    1,
  );
  await assert.rejects(
    getBookingIcs({ bookingId: pending.id, memberId: requesterA }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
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
    await db.notificationOutbox.count({
      where: { bookingId: { in: [first.id, second.id] }, kind: "CONFIRMED" },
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
  await assert.rejects(
    requestBooking({
      ...input,
      startsAt: new Date(base + 8 * hour),
      endsAt: new Date(base + 9 * hour),
    }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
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
    await db.notificationOutbox.count({ where: { bookingId: pending.id, kind: "CONFIRMED" } }),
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
      await db.notificationOutbox.findMany({ where: { bookingId: declined.id, kind: "DECLINED" } })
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
      await db.notificationOutbox.findMany({
        where: { bookingId: withdrawn.id, kind: "WITHDRAWN" },
      })
    ).map((row) => row.recipientId),
    [recipient],
  );
  await assert.rejects(
    declineBooking({ bookingId: withdrawn.id, memberId: recipient }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  for (const bookingId of [declined.id, withdrawn.id]) {
    await assert.rejects(
      getBookingIcs({ bookingId, memberId: requesterC }),
      (error) => error instanceof BookingError && error.code === "CONFLICT",
    );
  }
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
    await db.notificationOutbox.count({ where: { bookingId: pending.id, kind: "CONFIRMED" } }),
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
    await db.notificationOutbox.count({ where: { bookingId: first.id, kind: "REQUESTED" } }),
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

test("booking suggestions exclude both members' busy periods without leaking private titles", async () => {
  await db.member.update({ where: { id: bookable }, data: { isListed: true } });
  await db.memberAvailability.create({
    data: {
      memberId: bookable,
      startsAt: new Date(base + 6 * hour),
      endsAt: new Date(base + 9 * hour),
      timeZone: "Asia/Taipei",
    },
  });
  await db.memberEvent.createMany({
    data: [
      {
        memberId: bookable,
        title: "Private recipient work",
        startsAt: new Date(base + 6.5 * hour),
        endsAt: new Date(base + 7 * hour),
        timeZone: "Asia/Taipei",
      },
      {
        memberId: viewer,
        title: "Private requester work",
        startsAt: new Date(base + 8 * hour),
        endsAt: new Date(base + 8.5 * hour),
        timeZone: "Asia/Taipei",
      },
    ],
  });
  const recipients = await listBookableRecipients(viewer, new Date());
  const target = recipients.find((entry) => entry.id === bookable);
  assert.ok(target);
  assert.deepEqual(
    target.availability.map((window) => [window.startsAt, window.endsAt]),
    [
      [new Date(base + 6 * hour).toISOString(), new Date(base + 6.5 * hour).toISOString()],
      [new Date(base + 7 * hour).toISOString(), new Date(base + 8 * hour).toISOString()],
      [new Date(base + 8.5 * hour).toISOString(), new Date(base + 9 * hour).toISOString()],
    ],
  );
  assert.ok(!recipients.some((entry) => entry.id === recipient), "hidden members stay hidden");
  assert.doesNotMatch(JSON.stringify(recipients), /Private recipient work|Private requester work/);
});

test("booking suggestions include a free window after ten fully occupied windows", async () => {
  await db.member.update({ where: { id: tailBookable }, data: { isListed: true } });
  const start = base + 12 * hour;
  const quarterHour = 15 * 60 * 1000;
  await db.memberAvailability.createMany({
    data: Array.from({ length: 11 }, (_, index) => ({
      memberId: tailBookable,
      startsAt: new Date(start + index * quarterHour),
      endsAt: new Date(start + (index + 1) * quarterHour),
      timeZone: "Asia/Taipei",
    })),
  });
  await db.memberEvent.create({
    data: {
      memberId: tailBookable,
      title: "Do not expose this title",
      startsAt: new Date(start),
      endsAt: new Date(start + 10 * quarterHour),
      timeZone: "Asia/Taipei",
    },
  });
  const recipients = await listBookableRecipients(viewer, new Date());
  const target = recipients.find((entry) => entry.id === tailBookable);
  assert.ok(target);
  assert.deepEqual(
    target.availability.map(({ startsAt, endsAt }) => [startsAt, endsAt]),
    [
      [
        new Date(start + 10 * quarterHour).toISOString(),
        new Date(start + 11 * quarterHour).toISOString(),
      ],
    ],
  );
  assert.doesNotMatch(JSON.stringify(recipients), /Do not expose this title/);
});

test("default-open members remain discoverable, bookable, and conflict-safe without availability rows", async () => {
  await db.member.update({ where: { id: openMember }, data: { isListed: true } });
  const window = { startsAt: new Date(base + 30 * hour), endsAt: new Date(base + 33 * hour) };
  const input = {
    ...window,
    endsAt: new Date(base + 31 * hour),
    timeZone: "Asia/Taipei",
    requesterId: openRequester,
    participantIds: [openMember],
    expiresAt,
    purpose: "Default open request",
    requestKey: randomUUID(),
  };
  let target = (await listBookableRecipients(openRequester, new Date(), window)).find(
    (entry) => entry.id === openMember,
  );
  assert.ok(target);
  assert.deepEqual(
    target.availability.map(({ startsAt, endsAt }) => [startsAt, endsAt]),
    [[window.startsAt.toISOString(), window.endsAt.toISOString()]],
  );
  const pending = await requestBooking(input);
  assert.equal(
    (await acceptBooking({ bookingId: pending.id, memberId: openMember })).status,
    "CONFIRMED",
  );
  target = (await listBookableRecipients(openRequester, new Date(), window)).find(
    (entry) => entry.id === openMember,
  );
  assert.deepEqual(
    target.availability.map(({ startsAt, endsAt }) => [startsAt, endsAt]),
    [[input.endsAt.toISOString(), window.endsAt.toISOString()]],
  );
  await assert.rejects(
    requestBooking({ ...input, requesterId: openOther, requestKey: randomUUID() }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  const nextInput = {
    ...input,
    startsAt: input.endsAt,
    endsAt: new Date(base + 32 * hour),
    requestKey: randomUUID(),
  };
  const next = await requestBooking(nextInput);
  const blocker = await personal({
    memberId: openRequester,
    startsAt: nextInput.startsAt,
    endsAt: nextInput.endsAt,
    timeZone: input.timeZone,
    title: "Private blocker",
  });
  await assert.rejects(
    acceptBooking({ bookingId: next.id, memberId: openMember }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  const fullyBusy = (
    await listBookableRecipients(openRequester, new Date(), {
      startsAt: input.startsAt,
      endsAt: nextInput.endsAt,
    })
  ).find((entry) => entry.id === openMember);
  assert.ok(fullyBusy, "fully busy members remain in the people selector");
  assert.deepEqual(fullyBusy.availability, []);
  assert.doesNotMatch(JSON.stringify(fullyBusy), /Private blocker|Default open request/);
  await deleteEvent(openRequester, blocker.id);
  await addAvailability({
    memberId: openMember,
    startsAt: new Date(base + 32 * hour),
    endsAt: window.endsAt,
    timeZone: input.timeZone,
  });
  await assert.rejects(
    acceptBooking({ bookingId: next.id, memberId: openMember }),
    (error) => error instanceof BookingError && error.code === "CONFLICT",
  );
  await db.memberAvailability.deleteMany({ where: { memberId: openMember } });
  assert.equal(
    (await acceptBooking({ bookingId: next.id, memberId: openMember })).status,
    "CONFIRMED",
  );
  await db.memberAvailability.create({
    data: {
      memberId: openMember,
      startsAt: new Date(base - 6 * day),
      endsAt: new Date(base - 5 * day),
      timeZone: input.timeZone,
    },
  });
  target = (await listBookableRecipients(openOther, new Date(), window)).find(
    (entry) => entry.id === openMember,
  );
  // Expired extra slots no longer restrict the hours: the rest of the window is open.
  assert.deepEqual(
    target.availability.map(({ startsAt, endsAt }) => [startsAt, endsAt]),
    [[new Date(base + 32 * hour).toISOString(), window.endsAt.toISOString()]],
  );
});

test("availability rejects overlapping windows and concurrent duplicates", async () => {
  const slot = {
    memberId: viewer,
    startsAt: new Date(base + 20 * hour),
    endsAt: new Date(base + 21 * hour),
    timeZone: "Asia/Taipei",
  };
  await addAvailability(slot);
  for (const candidate of [slot, { ...slot, startsAt: new Date(base + 20.5 * hour) }]) {
    await assert.rejects(
      addAvailability(candidate),
      (error) => error instanceof BookingError && error.code === "CONFLICT",
    );
  }
  await addAvailability({
    ...slot,
    startsAt: slot.endsAt,
    endsAt: new Date(base + 22 * hour),
  });
  const concurrent = { ...slot, memberId: requesterC };
  const results = await Promise.allSettled([
    addAvailability(concurrent),
    addAvailability(concurrent),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.ok(rejected);
  assert.ok(rejected.reason instanceof BookingError, String(rejected.reason));
  assert.equal(rejected.reason.code, "CONFLICT");
  assert.equal(await db.memberAvailability.count({ where: { memberId: requesterC } }), 1);
});
