import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, test } from "node:test";
import { websiteDb } from "../src/server/db.server.ts";
import { requestBooking } from "../src/features/booking/server/booking.server.ts";

// Real handlers, Zod and PostgreSQL; only request identity/headers and Start's
// builder are supplied by this test. HTTP CSRF rejection stays in ssr.smoke.mjs.
const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(dbUrl.hostname));
assert.equal(dbUrl.port, testDbPort, "fixture writes are restricted to the local/CI website DB");
const state = { identity: null, headers: {}, methods: [] };
globalThis[Symbol.for("booking-notifications-test")] = state;
const source = 'const state = globalThis[Symbol.for("booking-notifications-test")];';
const stubs = {
  "@tanstack/react-start": `${source} export function createServerFn({method}) { let schema; return { middleware(){return this;}, validator(value) { schema=value; return this; }, handler(fn) { const call = args => fn({data:schema ? schema.parse(args?.data) : undefined}); call.method = method; return call; } }; }`,
  "@tanstack/react-start/server": `${source} export function setResponseHeader(name,value) { state.headers[name]=value; }`,
  "@/features/auth/server/identity.server": `${source} export async function currentIdentity() { return state.identity; }`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL ?? "";
    if (
      [
        "/calendar.functions.ts",
        "/booking.functions.ts",
        "/notification.functions.ts",
        "/member-guard.server.ts",
      ].some((file) => parent.endsWith(file)) &&
      specifier in stubs
    )
      return { url: `booking-notifications-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    const prefix = "booking-notifications-test:";
    if (url.startsWith(prefix))
      return { format: "module", source: stubs[url.slice(prefix.length)], shortCircuit: true };
    return next(url, context);
  },
});
const { acceptBookingFn, cancelBookingFn, declineBookingFn, withdrawBookingFn } =
  await import("../src/features/booking/server/booking.functions.ts");
const { getBookingNotificationsFn, markBookingNotificationReadFn } =
  await import("../src/features/booking/server/notification.functions.ts");
const db = websiteDb();
const members = Array.from({ length: 3 }, () => randomUUID());
const [requester, recipient, stranger] = members;
const login = (id) => {
  state.identity = { state: "authenticated", member: { id } };
};
after(async () => {
  try {
    await db.notification.deleteMany({ where: { recipientId: { in: members } } });
    await db.memberEvent.deleteMany({ where: { memberId: { in: members } } });
    await db.bookingParticipant.deleteMany({ where: { memberId: { in: members } } });
    await db.booking.deleteMany({ where: { requesterId: { in: members } } });
    await db.member.deleteMany({ where: { id: { in: members } } });
  } finally {
    hooks.deregister();
    delete globalThis[Symbol.for("booking-notifications-test")];
    await db.$disconnect();
  }
});

test("recipient inbox pagination, atomic reads, live booking actions and authenticated handlers", async () => {
  await db.member.createMany({
    data: members.map((id) => ({ id, displayName: "Notification fixture", isListed: false })),
  });
  const input = {
    requesterId: requester,
    participantIds: [recipient],
    startsAt: new Date(Date.now() + 3 * 86_400_000),
    endsAt: new Date(Date.now() + 3 * 86_400_000 + 1_800_000),
    timeZone: "Asia/Taipei",
    expiresAt: new Date(Date.now() + 86_400_000),
    purpose: "Private notification fixture",
    requestKey: randomUUID(),
  };
  const booking = await requestBooking(input);
  assert.match(booking.id, /^c[a-z0-9]{24}$/);
  const original = await db.notification.findFirstOrThrow({
    where: { subjectType: "booking", subjectId: booking.id },
  });
  assert.equal(original.readAt, null);
  assert.match(original.id, /^c[a-z0-9]{24}$/);
  assert.equal(original.topic, "booking.requested");
  assert.equal(original.url, `/workspace/calendar?booking=${booking.id}`);
  assert.deepEqual(
    (await db.notificationDelivery.findMany({ where: { notificationId: original.id } }))
      .map((row) => `${row.channel}:${row.state}`)
      .sort(),
    ["EMAIL:PENDING", "PUSH:PENDING"],
    "both outside channels are queued in the booking's transaction",
  );
  // Within 動態's 30-day window; identical timestamps exercise the cursor.
  const sameTime = new Date(Math.floor(Date.now() / 1000) * 1000 - 3_600_000);
  // More than one page, including identical timestamps, plus a different inbox.
  await db.notification.createMany({
    data: Array.from({ length: 26 }, (_, i) => ({
      id: randomUUID(),
      subjectType: "booking",
      subjectId: booking.id,
      recipientId: i === 25 ? requester : recipient,
      topic: "booking.requested",
      category: "invitation",
      url: "/workspace/calendar",
      data: original.data,
      dedupeKey: randomUUID(),
      createdAt: sameTime,
    })),
  });
  login(recipient);
  const first = await getBookingNotificationsFn();
  assert.equal(first.notifications.length, 20);
  assert.equal(first.unreadCount, 26);
  assert.equal(state.headers["Cache-Control"], "private, no-store");
  const second = await getBookingNotificationsFn({ data: first.nextCursor });
  assert.equal(second.notifications.length, 6);
  assert.equal(second.nextCursor, null);
  const ids = [...first.notifications, ...second.notifications].map((item) => item.id);
  assert.equal(new Set(ids).size, 26, "equal-time cursors must not skip or duplicate rows");
  assert.equal(
    await db.notification.count({ where: { recipientId: recipient, readAt: null } }),
    26,
  );
  for (const item of [...first.notifications, ...second.notifications]) {
    assert.equal(item.booking.id, booking.id);
    assert.equal(item.booking.status, "PENDING");
    assert.equal(item.readAt, null, "GET must never mark a notification read");
  }
  const strangerInbox = (login(stranger), await getBookingNotificationsFn());
  assert.deepEqual(strangerInbox.notifications, []);
  assert.equal(strangerInbox.unreadCount, 0);
  assert.deepEqual(await markBookingNotificationReadFn({ data: { id: original.id } }), {
    ok: false,
    error: "NOT_FOUND",
  });
  login(recipient);
  const readResults = await Promise.all(
    Array.from({ length: 6 }, () => markBookingNotificationReadFn({ data: { id: original.id } })),
  );
  assert.ok(readResults.every((result) => result.ok));
  assert.equal(new Set(readResults.map((result) => result.readAt)).size, 1);
  assert.deepEqual(
    await markBookingNotificationReadFn({ data: { id: original.id } }),
    readResults[0],
  );
  assert.equal(
    await db.notificationDelivery.count({
      where: { notificationId: original.id, sentAt: { not: null } },
    }),
    0,
    "reading must not claim email was sent",
  );
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status,
    "PENDING",
  );
  assert.equal((await getBookingNotificationsFn()).unreadCount, 25);
  assert.deepEqual(await markBookingNotificationReadFn({ data: { id: randomUUID() } }), {
    ok: false,
    error: "NOT_FOUND",
  });
  for (const identity of [
    null,
    { state: "authenticated", member: null },
    { state: "unavailable" },
  ]) {
    state.identity = identity;
    const code = identity?.state === "unavailable" ? "UNAVAILABLE" : "FORBIDDEN";
    assert.deepEqual(await markBookingNotificationReadFn({ data: { id: original.id } }), {
      ok: false,
      error: code,
      ...(code === "UNAVAILABLE" ? { reference: "IDENTITY_UNAVAILABLE" } : {}),
    });
    await assert.rejects(getBookingNotificationsFn(), (error) => error.code === code);
  }
  assert.throws(() => markBookingNotificationReadFn({ data: { id: "short" } }));
  assert.throws(() => getBookingNotificationsFn({ data: { id: original.id, createdAt: "bad" } }));
  assert.equal(markBookingNotificationReadFn.method, "POST", "mark-read handler must be a POST");
  assert.equal(getBookingNotificationsFn.method, "GET");
  login(stranger);
  assert.deepEqual(await acceptBookingFn({ data: { bookingId: booking.id } }), {
    ok: false,
    error: "FORBIDDEN",
  });
  login(recipient);
  assert.deepEqual(await acceptBookingFn({ data: { bookingId: booking.id } }), { ok: true });
  assert.equal(
    (await getBookingNotificationsFn()).notifications.find((item) => item.id === original.id)
      .booking.status,
    "CONFIRMED",
  );
  login(requester);
  assert.deepEqual(await cancelBookingFn({ data: { bookingId: booking.id } }), { ok: true });
  login(recipient);
  assert.equal(
    (await getBookingNotificationsFn()).notifications.find((item) => item.id === original.id)
      .booking.status,
    "CANCELED",
  );
  const declined = await requestBooking({ ...input, requestKey: randomUUID() });
  assert.deepEqual(await declineBookingFn({ data: { bookingId: declined.id } }), { ok: true });
  const withdrawn = await requestBooking({ ...input, requestKey: randomUUID() });
  login(requester);
  assert.deepEqual(await withdrawBookingFn({ data: { bookingId: withdrawn.id } }), { ok: true });
  login(recipient);
  const withdrawnItems = (await getBookingNotificationsFn()).notifications.filter(
    (item) => item.booking?.id === withdrawn.id,
  );
  assert.ok(withdrawnItems.length > 0);
  assert.ok(
    withdrawnItems.every((item) => item.booking.status === "WITHDRAWN" && !item.booking.awaitingMe),
  );
  await db.notificationDelivery.updateMany({
    where: { notificationId: original.id, channel: "EMAIL" },
    data: { state: "SENT", sentAt: new Date() },
  });
  const delivered = (await getBookingNotificationsFn()).notifications.find(
    (item) => item.id === original.id,
  );
  assert.equal(delivered.readAt, readResults[0].readAt);
  assert.equal(delivered.delivery, "sent", "email and in-app read state are independent");
});

test("action diagnostics identify the failing stage without logging secrets or query inputs", async () => {
  const { act } = await import("../src/features/booking/server/member-guard.server.ts");
  const logs = [];
  const original = console.error;
  console.error = (line) => logs.push(JSON.parse(line));
  try {
    state.identity = { state: "unavailable" };
    let called = false;
    assert.deepEqual(
      await act(async () => {
        called = true;
      }),
      {
        ok: false,
        error: "UNAVAILABLE",
        reference: "IDENTITY_UNAVAILABLE",
      },
    );
    assert.equal(called, false);
    login(recipient);
    const error = Object.assign(new Error("postgres://user:secret@example.test/private-input"), {
      code: "P2028",
    });
    assert.deepEqual(
      await act(async () => {
        throw error;
      }),
      {
        ok: false,
        error: "UNAVAILABLE",
        reference: "P2028",
      },
    );
    assert.deepEqual(
      logs.map(({ phase, reference }) => ({ phase, reference })),
      [
        { phase: "identity", reference: "IDENTITY_UNAVAILABLE" },
        { phase: "action", reference: "P2028" },
      ],
    );
    assert.doesNotMatch(JSON.stringify(logs), /secret|postgres:|private-input/);
  } finally {
    console.error = original;
  }
});

test("a later invitation keeps the organizer's meeting open after the first deadline", async () => {
  const { getCalendar, getBookingHistory } =
    await import("../src/features/booking/server/calendar.functions.ts");
  const { inviteToBooking } = await import("../src/features/booking/server/booking.server.ts");
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  members.push(...ids);
  await db.member.createMany({
    data: ids.map((id) => ({ id, displayName: "Deadline fixture", isListed: true })),
  });
  const [owner, first, later] = ids;
  const hour = 3600000;
  const startsAt = new Date(Date.now() + 47 * hour);
  const endsAt = new Date(startsAt.getTime() + hour);
  const { id: bookingId } = await requestBooking({
    requesterId: owner,
    participantIds: [first],
    startsAt,
    endsAt,
    timeZone: "Asia/Taipei",
    expiresAt: new Date(Date.now() + 24 * hour),
    purpose: "Staggered invitations",
    requestKey: randomUUID(),
  });
  await inviteToBooking({ bookingId, memberId: owner, participantIds: [later] });
  const expired = new Date(Date.now() - hour);
  const deadline = new Date(Date.now() + 11 * hour);
  await db.booking.update({ where: { id: bookingId }, data: { expiresAt: expired } });
  for (const [memberId, expiresAt] of [
    [first, expired],
    [later, deadline],
  ]) {
    await db.bookingParticipant.update({
      where: { bookingId_memberId: { bookingId, memberId } },
      data: { expiresAt },
    });
  }
  login(owner);
  const calendar = await getCalendar({
    data: { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
  });
  assert.equal(
    calendar.organizing.find((row) => row.bookingId === bookingId).expiresAt,
    deadline.toISOString(),
  );
  assert.deepEqual(await getBookingHistory(), []);
  login(later);
  assert.equal((await getBookingNotificationsFn()).notifications[0].booking.awaitingMe, true);
  login(owner);
  assert.deepEqual(await withdrawBookingFn({ data: { bookingId } }), { ok: true });
  login(later);
  assert.deepEqual(await acceptBookingFn({ data: { bookingId } }), {
    ok: false,
    error: "CONFLICT",
  });
  assert.ok(
    (await getBookingNotificationsFn()).notifications.every((row) => !row.booking.awaitingMe),
  );
});
