import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";

// The unified notification module against the local website database: notify() dedupe and
// preferences, the delivery worker's timing, push action tokens, and the 個人設定 server
// functions. Outside channels are replaced by recording adapters; nothing leaves the host.
const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(dbUrl.hostname));
assert.equal(dbUrl.port, testDbPort);
const state = { identity: null, headers: {} };
globalThis[Symbol.for("notifications-test")] = state;
const source = 'const state = globalThis[Symbol.for("notifications-test")];';
const stubs = {
  "@tanstack/react-start": `${source} export function createServerFn({method}) { let schema; return { validator(value) { schema=value; return this; }, handler(fn) { const call = args => fn({data:schema ? schema.parse(args?.data) : undefined}); call.method = method; return call; } }; }`,
  "@tanstack/react-start/server": `${source} export function setResponseHeader(name,value) { state.headers[name]=value; }`,
  "@/features/auth/server/identity.server": `${source} export async function currentIdentity() { return state.identity; }`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL ?? "";
    if (
      ["/notifications.functions.ts", "/member-guard.server.ts", "/availability.functions.ts"].some(
        (file) => parent.endsWith(file),
      ) &&
      specifier in stubs
    )
      return { url: `notifications-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    const prefix = "notifications-test:";
    if (url.startsWith(prefix))
      return { format: "module", source: stubs[url.slice(prefix.length)], shortCircuit: true };
    return next(url, context);
  },
});

const { websiteDb } = await import("../src/server/db.server.ts");
const { notify } = await import("../src/features/notifications/server/notify.server.ts");
const { deliverNotifications } =
  await import("../src/features/notifications/server/delivery.server.ts");
const { performAction } = await import("../src/features/notifications/server/act.server.ts");
const { bookingTopics } = await import("../src/features/booking/server/booking-topics.ts");
const { collaborationTopics } =
  await import("../src/features/content/server/collaboration-topics.ts");
const { requestBooking, declineBooking } =
  await import("../src/features/booking/server/booking.server.ts");
const fns = await import("../src/features/notifications/server/notifications.functions.ts");
const { saveCalendarPreferencesFn } =
  await import("../src/features/booking/server/availability.functions.ts");

// After the imports: the database module loads .env.local, which would bring them back.
delete process.env.MAIL_WORKER_URL;
delete process.env.MAILPIT_URL;
delete process.env.WEB_PUSH_PRIVATE_KEY;

const db = websiteDb();
const members = Array.from({ length: 5 }, () => randomUUID());
const [organizer, invitee, other, quiet, actor] = members;
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const login = (id, roles = ["member"]) => {
  state.identity = { state: "authenticated", member: { id }, roles };
};

/** Records what each channel was asked to send and answers with `answer`. */
function recorder(answer = () => ({ status: "sent" })) {
  const sent = [];
  const adapter = (channel, respectsQuietHours) => ({
    respectsQuietHours,
    async send(recipient, message, extras) {
      sent.push({ channel, recipient: recipient.id, message, extras });
      return answer(channel, recipient);
    },
  });
  return { sent, adapters: { EMAIL: adapter("EMAIL", false), PUSH: adapter("PUSH", true) } };
}
const deliveries = (notificationId) =>
  db.notificationDelivery.findMany({ where: { notificationId }, orderBy: { channel: "asc" } });
const facts = (title = "Fixture") => ({
  title,
  startsAt: new Date(Date.now() + 3 * day).toISOString(),
  endsAt: new Date(Date.now() + 3 * day + hour).toISOString(),
  organizerId: organizer,
});

before(async () => {
  await db.member.createMany({
    data: members.map((id, index) => ({
      id,
      displayName: `Notify ${index}`,
      isListed: true,
      notificationEmail: `notify${index}@hsulab.test`,
      // Email/push delivery and action tokens run only for profiles bound to a live account.
      centralIssuer: "https://notify-fixture.invalid",
      centralSubject: id,
    })),
  });
  await db.pushSubscription.createMany({
    data: [invitee, quiet, other].map((memberId) => ({
      memberId,
      endpoint: `https://fcm.googleapis.com/fcm/send/test-${randomUUID()}`,
      p256dh: "A".repeat(87),
      auth: "B".repeat(22),
      label: "Fixture phone",
    })),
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
    hooks.deregister();
    delete globalThis[Symbol.for("notifications-test")];
    await db.$disconnect();
  }
});

test("notify writes one row per recipient, skips the actor, dedupes and follows preferences", async () => {
  // `other` wants collaboration news by push only, not in the inbox; `quiet` wants none.
  await db.notificationPreference.createMany({
    data: [
      { memberId: other, category: "collaboration", channel: "PUSH", enabled: true },
      { memberId: other, category: "collaboration", channel: "INBOX", enabled: false },
      { memberId: quiet, category: "collaboration", channel: "INBOX", enabled: false },
    ],
  });
  const subject = { type: "post", id: randomUUID() };
  const send = () =>
    notify(db, collaborationTopics.edited, {
      recipients: [invitee, other, quiet, actor, invitee],
      subject,
      actorId: actor,
      data: { title: "Shared notes", kind: "blog" },
      dedupeKey: `test:${subject.id}`,
    });
  assert.equal(await send(), 2, "the actor and the member with everything off are skipped");
  assert.equal(await send(), 0, "a retry adds nothing");
  const rows = await db.notification.findMany({
    where: { subjectId: subject.id },
    include: { deliveries: true },
  });
  const of = (id) => rows.find((row) => row.recipientId === id);
  assert.equal(rows.length, 2);
  assert.equal(of(invitee).archivedAt, null);
  assert.deepEqual(of(invitee).deliveries, [], "collaboration email and push are off by default");
  assert.equal(of(invitee).url, `/workspace/content?kind=blog&id=${subject.id}`);
  assert.equal(of(invitee).dedupeKey, `test:${subject.id}:${invitee}`);
  assert.ok(of(other).archivedAt, "kept out of the inbox, still delivered by push");
  assert.deepEqual(
    of(other).deliveries.map((row) => row.channel),
    ["PUSH"],
  );
  // The topic's schema guards what is stored.
  await assert.rejects(
    notify(db, collaborationTopics.edited, {
      recipients: [invitee],
      subject,
      data: { title: "x", kind: "nope" },
      dedupeKey: "bad",
    }),
  );
});

test("delivery retries with backoff, waits out quiet hours, honours switches and gives up", async () => {
  const subject = { type: "booking", id: randomUUID() };
  await notify(db, bookingTopics.confirmed, {
    recipients: [invitee, quiet],
    subject,
    data: facts("Timing fixture"),
    dedupeKey: `timing:${subject.id}`,
  });
  // Deliveries are due from the database's clock at insert; the worker runs after.
  const now = new Date(Date.now() + 1000);
  const row = (id) =>
    db.notification.findFirstOrThrow({ where: { subjectId: subject.id, recipientId: id } });
  const mine = await row(invitee);
  const theirs = await row(quiet);
  // Quiet hours around this very minute, in UTC.
  const local = now.getUTCHours() * 60 + now.getUTCMinutes();
  const start = (Math.floor(local / 15) * 15 - 60 + 1440) % 1440;
  const end = (start + 180) % 1440;
  await db.notificationSettings.create({
    data: { memberId: quiet, quietStart: start, quietEnd: end, timeZone: "UTC" },
  });

  const failing = recorder(() => ({ status: "retry", code: "worker_503" }));
  await deliverNotifications(now, 200, failing);
  const [email, push] = await deliveries(mine.id);
  assert.equal(email.state, "PENDING");
  assert.equal(email.attempts, 1);
  assert.equal(email.errorCode, "worker_503");
  assert.equal(email.nextAt.getTime(), now.getTime() + minute, "first retry after a minute");
  assert.equal(push.attempts, 1);
  const [quietEmail, quietPush] = await deliveries(theirs.id);
  assert.equal(quietEmail.attempts, 1, "email is not held by quiet hours");
  assert.equal(quietPush.attempts, 0, "waiting is not an attempt");
  assert.equal(quietPush.state, "PENDING");
  assert.ok(quietPush.nextAt > now, "held until quiet hours end");
  assert.equal(
    (quietPush.nextAt.getUTCHours() * 60 + quietPush.nextAt.getUTCMinutes()) % 1440,
    end,
  );
  assert.ok(!failing.sent.some((item) => item.channel === "PUSH" && item.recipient === quiet));

  const second = new Date(now.getTime() + minute + 1000);
  await deliverNotifications(second, 200, failing);
  const [again] = await deliveries(mine.id);
  assert.equal(again.attempts, 2);
  assert.equal(again.nextAt.getTime(), second.getTime() + 5 * minute, "then five minutes");

  // Switched off after it was queued: the current choice wins.
  await db.notificationPreference.create({
    data: { memberId: invitee, category: "booking", channel: "PUSH", enabled: false },
  });
  const working = recorder();
  await deliverNotifications(new Date(second.getTime() + 6 * minute), 200, working);
  const [sentEmail, offPush] = await deliveries(mine.id);
  assert.equal(sentEmail.state, "SENT");
  assert.ok(sentEmail.sentAt);
  assert.equal(offPush.state, "SKIPPED");
  assert.equal(offPush.errorCode, "turned_off");
  const mail = working.sent.find((item) => item.channel === "EMAIL" && item.recipient === invitee);
  assert.match(mail.message.title, /「Timing fixture」/);
  assert.match(mail.message.url, new RegExp(`/workspace/calendar\\?booking=${subject.id}$`));

  // Near the end of the day, the next retry would be too late: given up.
  const late = await db.notification.create({
    data: {
      recipientId: invitee,
      topic: "booking.confirmed",
      category: "booking",
      subjectType: "booking",
      subjectId: subject.id,
      url: "/workspace/calendar",
      data: facts("Late fixture"),
      dedupeKey: randomUUID(),
      createdAt: new Date(now.getTime() - 23 * hour),
      deliveries: { create: { channel: "EMAIL", attempts: 4 } },
    },
  });
  await deliverNotifications(now, 200, failing);
  const [gaveUp] = await deliveries(late.id);
  assert.equal(gaveUp.state, "FAILED");
  assert.equal(gaveUp.errorCode, "gave_up");
  assert.equal(gaveUp.attempts, 5);

  // A lease: a claimed delivery is not claimed again by a second worker.
  const leased = await db.notification.create({
    data: {
      recipientId: invitee,
      topic: "booking.confirmed",
      category: "booking",
      subjectType: "booking",
      subjectId: subject.id,
      url: "/workspace/calendar",
      data: facts("Leased fixture"),
      dedupeKey: randomUUID(),
      deliveries: { create: { channel: "EMAIL" } },
    },
  });
  const slow = recorder();
  const results = await Promise.all([
    deliverNotifications(new Date(), 200, slow),
    deliverNotifications(new Date(), 200, slow),
  ]);
  assert.ok(results);
  assert.equal(
    slow.sent.filter((item) => item.message.title.includes("Leased fixture")).length,
    1,
    "SKIP LOCKED and the lease send it once",
  );
  assert.equal((await deliveries(leased.id))[0].state, "SENT");
});

let invitationSlot = 0;
/** Requests a meeting and delivers its push, returning the invitee's one-time token. */
async function invitation(title, requesterId = organizer) {
  // Each invitation gets its own hour on a weekday inside default working hours (01:00–09:00
  // UTC is 09:00–17:00 Taipei): random times could overlap and fail as a booking CONFLICT.
  const slot = invitationSlot++;
  const startsAt = new Date(Date.now() + (5 + slot) * day);
  startsAt.setUTCHours(1 + (slot % 7), 0, 0, 0);
  // At 01:00–08:00 UTC the UTC and Taipei dates agree, so the UTC weekday is Taipei's.
  while ([0, 6].includes(startsAt.getUTCDay())) startsAt.setTime(startsAt.getTime() + day);
  const booking = await requestBooking({
    requesterId,
    participantIds: [invitee],
    startsAt,
    endsAt: new Date(startsAt.getTime() + hour),
    timeZone: "Asia/Taipei",
    expiresAt: new Date(Date.now() + day),
    purpose: title,
    requestKey: randomUUID(),
  });
  const pushes = recorder();
  await deliverNotifications(new Date(), 200, pushes);
  const push = pushes.sent.find(
    (item) =>
      item.channel === "PUSH" && item.recipient === invitee && item.message.title.includes(title),
  );
  assert.ok(push, "the invitation was pushed");
  return { booking, push, token: push.extras.token };
}

test("push actions run once with a hashed token, re-check the recipient and state, and expire", async () => {
  await db.notificationPreference.deleteMany({ where: { memberId: invitee } });
  const first = await invitation("Action fixture");
  assert.deepEqual(first.push.extras.actions, [
    { action: "accept", title: "接受" },
    { action: "decline", title: "婉拒" },
  ]);
  assert.match(first.push.message.path, /^\/workspace\/calendar\?booking=/);
  assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
  const stored = await db.notificationActionToken.findFirstOrThrow({
    where: { notification: { subjectId: first.booking.id, recipientId: invitee } },
  });
  assert.equal(stored.tokenHash, createHash("sha256").update(first.token).digest("hex"));
  assert.ok(!JSON.stringify(stored).includes(first.token), "only the hash is stored");
  assert.deepEqual(stored.actions, ["accept", "decline"]);

  assert.deepEqual(await performAction({ token: first.token }, "t1"), {
    ok: false,
    error: "INVALID",
  });
  assert.deepEqual(await performAction({ token: first.token, action: "cancel" }, "t1"), {
    ok: false,
    error: "GONE",
  });
  assert.deepEqual(await performAction({ token: "x".repeat(43), action: "accept" }, "t1"), {
    ok: false,
    error: "GONE",
  });
  const accepted = await performAction({ token: first.token, action: "accept" }, "t1");
  assert.equal(accepted.ok, true);
  assert.equal(accepted.title, "已接受邀請");
  assert.equal(accepted.url, `/workspace/calendar?booking=${first.booking.id}`);
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: first.booking.id } })).status,
    "CONFIRMED",
  );
  assert.equal(
    (
      await db.bookingParticipant.findFirstOrThrow({
        where: { bookingId: first.booking.id, memberId: invitee },
      })
    ).response,
    "ACCEPTED",
    "the action ran as the notification's recipient",
  );
  for (const action of ["accept", "decline"])
    assert.deepEqual(await performAction({ token: first.token, action }, "t1"), {
      ok: false,
      error: "GONE",
    });

  // Already answered on the site: the server's re-check refuses, and the token is spent.
  const second = await invitation("Answered fixture");
  await declineBooking({ bookingId: second.booking.id, memberId: invitee });
  const refused = await performAction({ token: second.token, action: "accept" }, "t1");
  assert.equal(refused.ok, false);
  assert.equal(refused.error, "FORBIDDEN");
  assert.equal(refused.url, `/workspace/calendar?booking=${second.booking.id}`);
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: second.booking.id } })).status,
    "DECLINED",
  );
  assert.equal(
    (await performAction({ token: second.token, action: "accept" }, "t1")).error,
    "GONE",
  );

  // Expired.
  const third = await invitation("Expired fixture", actor);
  await db.notificationActionToken.updateMany({
    where: { tokenHash: createHash("sha256").update(third.token).digest("hex") },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  assert.equal(
    (await performAction({ token: third.token, action: "decline" }, "t1")).error,
    "GONE",
  );
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: third.booking.id } })).status,
    "PENDING",
  );

  // Concurrent uses: exactly one runs.
  const fourth = await invitation("Race fixture", actor);
  const raced = await Promise.all(
    Array.from({ length: 4 }, () =>
      performAction({ token: fourth.token, action: "decline" }, "t2"),
    ),
  );
  assert.equal(raced.filter((result) => result.ok).length, 1);

  // The organizer's own news has no buttons and no token.
  const pushes = recorder();
  await deliverNotifications(new Date(), 200, pushes);
  assert.ok(pushes.sent.every((item) => item.recipient !== organizer || !item.extras.token));
});

test("settings functions act only on the signed-in member's switches and devices", async () => {
  state.identity = null;
  await assert.rejects(fns.getNotificationSettingsFn(), (error) => error.code === "FORBIDDEN");
  assert.deepEqual(await fns.saveQuietHoursFn({ data: null }), { ok: false, error: "FORBIDDEN" });

  login(invitee);
  const settings = await fns.getNotificationSettingsFn();
  assert.equal(state.headers["Cache-Control"], "private, no-store");
  assert.deepEqual(
    settings.matrix.map((row) => row.category),
    ["invitation", "booking", "reminder", "collaboration"],
    "administrator categories are not offered to members",
  );
  assert.deepEqual(settings.matrix[2].channels, { inbox: true, email: false, push: true });
  assert.equal(settings.email, "n•••@hsulab.test");
  assert.equal(settings.pushKey, null);
  assert.equal(settings.devices.length, 1);
  const mine = settings.devices[0];

  assert.deepEqual(
    await fns.saveNotificationPreferenceFn({
      data: { category: "system", channel: "email", enabled: false },
    }),
    { ok: false, error: "INVALID" },
  );
  assert.throws(() =>
    fns.saveNotificationPreferenceFn({
      data: { category: "booking", channel: "sms", enabled: true },
    }),
  );
  assert.deepEqual(
    await fns.saveNotificationPreferenceFn({
      data: { category: "reminder", channel: "email", enabled: true },
    }),
    { ok: true },
  );
  assert.equal((await fns.getNotificationSettingsFn()).matrix[2].channels.email, true);
  login(actor, ["admin"]);
  assert.ok(
    (await fns.getNotificationSettingsFn()).matrix.some((row) => row.category === "system"),
  );
  assert.deepEqual(
    await fns.saveNotificationPreferenceFn({
      data: { category: "system", channel: "push", enabled: true },
    }),
    { ok: true },
  );

  login(invitee);
  for (const bad of [
    { start: 600, end: 600, timeZone: "UTC" },
    { start: 605, end: 700, timeZone: "UTC" },
    { start: 0, end: 1440, timeZone: "UTC" },
    { start: 1320, end: 420, timeZone: "Mars/Base" },
  ])
    assert.deepEqual(await fns.saveQuietHoursFn({ data: bad }), { ok: false, error: "INVALID" });
  assert.deepEqual(
    await fns.saveQuietHoursFn({ data: { start: 1320, end: 420, timeZone: "Asia/Taipei" } }),
    { ok: true },
  );
  assert.deepEqual((await fns.getNotificationSettingsFn()).quietHours, {
    start: 1320,
    end: 420,
    timeZone: "Asia/Taipei",
  });
  assert.deepEqual(await fns.saveQuietHoursFn({ data: null }), { ok: true });
  assert.equal((await fns.getNotificationSettingsFn()).quietHours, null);

  // Someone else's device: not renamed, not tested, not removed.
  const theirs = await db.pushSubscription.findFirstOrThrow({ where: { memberId: other } });
  assert.deepEqual(
    await fns.renamePushSubscriptionFn({ data: { id: theirs.id, label: "Mine now" } }),
    { ok: false, error: "NOT_FOUND" },
  );
  assert.deepEqual(await fns.sendTestPushFn({ data: { id: theirs.id } }), {
    ok: false,
    error: "NOT_FOUND",
  });
  assert.deepEqual(await fns.removePushSubscriptionFn({ data: { target: theirs.id } }), {
    ok: true,
  });
  assert.equal(
    (await db.pushSubscription.findUniqueOrThrow({ where: { id: theirs.id } })).label,
    "Fixture phone",
  );
  assert.deepEqual(
    await fns.renamePushSubscriptionFn({ data: { id: mine.id, label: "  Work\nphone  " } }),
    { ok: true },
  );
  assert.equal(
    (await db.pushSubscription.findUniqueOrThrow({ where: { id: mine.id } })).label,
    "Work phone",
  );
  assert.deepEqual(await fns.renamePushSubscriptionFn({ data: { id: mine.id, label: " " } }), {
    ok: false,
    error: "INVALID",
  });
  assert.deepEqual(await fns.sendTestPushFn({ data: { id: mine.id } }), {
    ok: false,
    error: "UNAVAILABLE",
    reference: "DEPENDENCY_UNAVAILABLE",
  });

  // Inbox reads are the member's own.
  const someone = await db.notification.findFirstOrThrow({ where: { recipientId: other } });
  assert.deepEqual(await fns.markNotificationReadFn({ data: { id: someone.id } }), {
    ok: false,
    error: "NOT_FOUND",
  });
  assert.deepEqual(await fns.markAllNotificationsReadFn({ data: { category: "booking" } }), {
    ok: true,
  });
  assert.equal(
    await db.notification.count({
      where: { recipientId: invitee, category: "booking", readAt: null },
    }),
    0,
  );
  assert.equal(
    (await db.notification.findUniqueOrThrow({ where: { id: someone.id } })).readAt,
    null,
  );

  // 行事曆偏好.
  for (const bad of [
    { weekStart: 1, defaultMeetingMinutes: 50, defaultAlertMinutes: 15 },
    { weekStart: 1, defaultMeetingMinutes: 600, defaultAlertMinutes: 15 },
    { weekStart: 1, defaultMeetingMinutes: 60, defaultAlertMinutes: 7 },
  ])
    assert.deepEqual(await saveCalendarPreferencesFn({ data: bad }), {
      ok: false,
      error: "INVALID",
    });
  assert.throws(() =>
    saveCalendarPreferencesFn({
      data: { weekStart: 3, defaultMeetingMinutes: 60, defaultAlertMinutes: 15 },
    }),
  );
  assert.deepEqual(
    await saveCalendarPreferencesFn({
      data: { weekStart: 0, defaultMeetingMinutes: 30, defaultAlertMinutes: null },
    }),
    { ok: true },
  );
  const saved = await db.bookingSettings.findUniqueOrThrow({ where: { memberId: invitee } });
  assert.deepEqual(
    [saved.weekStart, saved.defaultMeetingMinutes, saved.defaultAlertMinutes],
    [0, 30, null],
  );
});

test("administrator recipients come from a fresh, still-bound role snapshot only", async () => {
  const { siteAdminIds, siteEditorIds, syncNotifyLevel } =
    await import("../src/features/notifications/server/admin-recipients.server.ts");
  const { memberBoundTopic } = await import("../src/features/members/server/membership-topics.ts");
  const issuer = `https://issuer.test/${randomUUID()}`;
  const subjects = Object.fromEntries(members.map((id) => [id, randomUUID()]));
  for (const id of members)
    await db.member.update({
      where: { id },
      data: { centralIssuer: issuer, centralSubject: subjects[id], notifyLevel: null },
    });
  const now = new Date();
  await syncNotifyLevel(issuer, subjects[organizer], "admin", now);
  await syncNotifyLevel(issuer, subjects[actor], "editor", now);
  await syncNotifyLevel(issuer, subjects[quiet], "admin", new Date(now.getTime() - 31 * day));
  await syncNotifyLevel(issuer, subjects[other], "admin", now);
  await db.member.update({
    where: { id: other },
    data: { centralIssuer: null, centralSubject: null },
  });
  const ours = (ids) => ids.filter((id) => members.includes(id)).sort();
  assert.deepEqual(ours(await siteAdminIds(db)), [organizer], "stale and unbound are skipped");
  assert.deepEqual(ours(await siteEditorIds(db)), [organizer, actor].sort());
  // Losing the role clears it at the next verified sign-in.
  await syncNotifyLevel(issuer, subjects[organizer], null, now);
  assert.deepEqual(ours(await siteAdminIds(db)), []);
  const row = await db.member.findUniqueOrThrow({ where: { id: organizer } });
  assert.equal(row.notifyLevelObservedAt, null);
  // An unchanged level is not rewritten within a day.
  assert.equal(await syncNotifyLevel(issuer, subjects[actor], "editor", now), 0);
  // Membership news reaches the administrators found this way.
  await syncNotifyLevel(issuer, subjects[invitee], "admin", now);
  const subject = { type: "member", id: randomUUID() };
  await notify(db, memberBoundTopic, {
    recipients: ours(await siteAdminIds(db)),
    subject,
    data: { name: "New person", origin: "auto-create" },
    dedupeKey: `membership:${subject.id}`,
  });
  assert.deepEqual(
    (await db.notification.findMany({ where: { subjectId: subject.id } })).map(
      (n) => n.recipientId,
    ),
    [invitee],
  );
});
