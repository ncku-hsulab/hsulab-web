import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, mock, test } from "node:test";

// Every sessionless channel (email, push, ICS, push actions, administrator recipients) must
// skip profiles that are unbound or that Portal reported gone. One fake database serves all.
const key = Symbol.for("identity-status-test");
const state = { db: {} };
globalThis[key] = state;
process.env.WEBSITE_SESSION_SECRET = "s".repeat(32);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/server/db.server")
      return { url: "identity-status-test:db", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "identity-status-test:db")
      return {
        format: "module",
        source: `export function websiteDb() { return globalThis[Symbol.for("identity-status-test")].db; }`,
        shortCircuit: true,
      };
    return next(url, context);
  },
});
const { activeIdentityWhere, isActiveIdentity } =
  await import("../src/features/auth/lib/identity-status.ts");
const { directoryVerdict, syncCentralAccounts } =
  await import("../src/features/auth/server/directory-sync.server.ts");
const { deliverNotifications } =
  await import("../src/features/notifications/server/delivery.server.ts");
const { calendarFeedIcs } = await import("../src/features/booking/server/calendar-feed.server.ts");
const { performAction } = await import("../src/features/notifications/server/act.server.ts");
const { siteAdminIds } =
  await import("../src/features/notifications/server/admin-recipients.server.ts");
const { changesAccount, dropSessionlessCredentials } =
  await import("../src/features/members/server/member-account-merge.server.ts");
const { transfersDevice } =
  await import("../src/features/notifications/server/preferences.server.ts");
after(() => {
  hooks.deregister();
  mock.restoreAll();
  delete globalThis[key];
});

const issuer = "https://portal.example.invalid";
const bound = { centralIssuer: issuer, centralSubject: "s", identityRevokedAt: null };
const revoked = { ...bound, identityRevokedAt: new Date("2026-11-01T00:00:00Z") };
const unbound = { centralIssuer: null, centralSubject: null, identityRevokedAt: null };
const uuid = (n) => `00000000-0000-4000-8000-00000000000${n}`;

test("a profile is active while bound and not reported gone; not signing in changes nothing", () => {
  assert.equal(isActiveIdentity(bound), true);
  assert.equal(isActiveIdentity(revoked), false);
  assert.equal(isActiveIdentity(unbound), false);
  assert.equal(isActiveIdentity(null), false);
  assert.deepEqual(activeIdentityWhere, {
    centralIssuer: { not: null },
    centralSubject: { not: null },
    identityRevokedAt: null,
  });
});

test("the directory marks unlisted accounts and follows confirmed address changes", async () => {
  const item = (n, email) => ({ subject: uuid(n), displayName: "P", username: "p", email });
  const member = { centralSubject: uuid(1), notificationEmail: "old@lab.test" };
  assert.deepEqual(directoryVerdict(member, []), { revoked: true });
  assert.deepEqual(directoryVerdict(member, [item(1, "OLD@lab.test")]), {
    revoked: false,
    email: null,
  });
  assert.deepEqual(directoryVerdict(member, [item(1, "new@lab.test")]), {
    revoked: false,
    email: "new@lab.test",
  });
  assert.deepEqual(
    directoryVerdict({ ...member, notificationEmail: null }, [item(1, "pending@lab.test")]),
    { revoked: false, email: null },
    "no verified address yet: a pending account's address is not adopted",
  );

  const writes = [];
  state.db = {
    member: {
      async findMany({ where }) {
        assert.deepEqual(where, {
          centralIssuer: issuer,
          centralSubject: { not: null },
          identityRevokedAt: null,
        });
        return [1, 2, 3].map((n) => ({
          id: `m${n}`,
          centralSubject: uuid(n),
          notificationEmail: `m${n}@lab.test`,
        }));
      },
    },
    async $executeRaw(sql, ...values) {
      writes.push([sql.join("?").includes("identityRevokedAt") ? "revoke" : "email", values]);
      return 1;
    },
  };
  const listed = { [uuid(1)]: "m1@lab.test", [uuid(2)]: "moved@lab.test" };
  const requests = [];
  mock.method(globalThis, "fetch", async (url, init) => {
    const subject = new URL(url).searchParams.get("subject");
    requests.push([new URL(url).pathname, init.headers.Authorization, init.redirect]);
    const items = listed[subject] ? [item(Number(subject.at(-1)), listed[subject])] : [];
    return new Response(JSON.stringify({ items }), { status: 200 });
  });
  const counts = await syncCentralAccounts(new URL(issuer), "admin-token", new Date(0));
  assert.deepEqual(counts, { checked: 3, revoked: 1, emails: 1 });
  assert.deepEqual(requests[0], ["/api/v1/member-directory", "Bearer admin-token", "error"]);
  assert.deepEqual(
    writes.map(([kind]) => kind),
    ["email", "revoke"],
  );
  assert.equal(writes[0][1][0], "moved@lab.test");
  assert.deepEqual(writes[1][1].slice(1), [issuer, uuid(3)]);

  // An unavailable directory is never read as a revocation.
  writes.length = 0;
  mock.method(globalThis, "fetch", async () => new Response("{}", { status: 503 }));
  await assert.rejects(syncCentralAccounts(new URL(issuer), "admin-token"));
  assert.equal(writes.length, 0);
});

test("email and push delivery skip unbound and revoked recipients before sending", async () => {
  const updates = [];
  const row = (id, recipient) => ({
    id,
    channel: id.startsWith("e") ? "EMAIL" : "PUSH",
    attempts: 0,
    notification: {
      id: `n-${id}`,
      activeUntil: null,
      createdAt: new Date(),
      recipient: {
        id: `r-${id}`,
        ...recipient,
        notificationEmail: "old@lab.test",
        pushSubscriptions: [
          { id: "d", endpoint: "https://fcm.googleapis.com/x", p256dh: "k", auth: "a" },
        ],
        notificationPreferences: [],
      },
    },
  });
  state.db = {
    async $queryRaw() {
      return [{ id: "e1" }, { id: "p1" }, { id: "e2" }];
    },
    notificationDelivery: {
      async findMany() {
        return [row("e1", revoked), row("p1", revoked), row("e2", unbound)];
      },
      async update({ where, data }) {
        updates.push([where.id, data.state, data.errorCode]);
      },
    },
  };
  const sent = [];
  const adapter = {
    respectsQuietHours: false,
    send: async (to) => (sent.push(to), { status: "sent" }),
  };
  await deliverNotifications(new Date(), 10, { adapters: { EMAIL: adapter, PUSH: adapter } });
  assert.equal(sent.length, 0, "no address or device is reached");
  assert.deepEqual(updates, [
    ["e1", "SKIPPED", "inactive_recipient"],
    ["p1", "SKIPPED", "inactive_recipient"],
    ["e2", "SKIPPED", "inactive_recipient"],
  ]);
});

test("the ICS feed stops for an unbound or revoked profile", async () => {
  let member = revoked;
  state.db = {
    calendarFeed: {
      async findUnique(args) {
        assert.deepEqual(args.include, {
          member: {
            select: { centralIssuer: true, centralSubject: true, identityRevokedAt: true },
          },
        });
        return { memberId: "m", lastReadAt: new Date(), member };
      },
    },
    memberEvent: { findMany: async () => [] },
  };
  const token = "A".repeat(43);
  assert.equal(await calendarFeedIcs(token), null);
  member = unbound;
  assert.equal(await calendarFeedIcs(token), null);
  member = bound;
  assert.match(await calendarFeedIcs(token), /BEGIN:VCALENDAR/);
});

test("a push action token stops working once its recipient is unbound or revoked", async () => {
  let recipient = revoked;
  let authorized = 0;
  state.db = {
    async $transaction(run) {
      return run({
        $queryRaw: async () => [{ notificationId: "n1" }],
        notificationActionToken: { updateMany: async () => ({ count: 0 }) },
        notification: {
          findUnique: async () => ({
            recipientId: "r1",
            topic: "booking.requested",
            subjectType: "booking",
            subjectId: "b1",
            url: "/workspace/calendar",
            recipient,
          }),
        },
      });
    },
    bookingParticipant: {
      findUnique: async () => {
        authorized++;
        return null;
      },
    },
  };
  const body = { token: "T".repeat(43), action: "accept" };
  assert.equal((await performAction(body, "client:a")).error, "FORBIDDEN");
  recipient = unbound;
  assert.equal((await performAction(body, "client:a")).error, "FORBIDDEN");
  assert.equal(authorized, 0, "the booking is never consulted for a revoked recipient");
  recipient = bound;
  await performAction(body, "client:a");
  assert.equal(authorized, 1, "an active recipient reaches the topic's own checks");
});

test("administrator notifications go only to active profiles", async () => {
  let where;
  await siteAdminIds({
    member: {
      async findMany(args) {
        where = args.where;
        return [];
      },
    },
  });
  assert.equal(where.identityRevokedAt, null);
  assert.deepEqual(where.centralSubject, { not: null });
});

test("unbinding or rebinding drops devices, the feed and unused action tokens", async () => {
  const before = { centralIssuer: issuer, centralSubject: "a" };
  assert.equal(changesAccount(before, { issuer, subject: "a" }), false);
  assert.equal(changesAccount(before, { issuer, subject: "b" }), true);
  assert.equal(changesAccount(before, { issuer, subject: null }), true);
  assert.equal(changesAccount(before, { issuer: "https://other.invalid", subject: "a" }), true);
  assert.equal(
    changesAccount({ centralIssuer: null, centralSubject: null }, { issuer, subject: null }),
    false,
  );
  const calls = [];
  const table = (name) => ({ deleteMany: async (args) => calls.push([name, args.where]) });
  await dropSessionlessCredentials(
    {
      pushSubscription: table("push"),
      calendarFeed: table("feed"),
      notificationActionToken: table("token"),
    },
    "m1",
  );
  assert.deepEqual(calls, [
    ["push", { memberId: "m1" }],
    ["feed", { memberId: "m1" }],
    ["token", { usedAt: null, notification: { recipientId: "m1" } }],
  ]);
});

test("a device moves to the next member only when the browser's keys match", () => {
  const stored = { memberId: "a", p256dh: "P".repeat(87), auth: "S".repeat(22) };
  const keys = { p256dh: stored.p256dh, auth: stored.auth };
  assert.equal(transfersDevice(null, "b", keys), "own");
  assert.equal(transfersDevice(stored, "a", { p256dh: "x", auth: "y" }), "own");
  assert.equal(transfersDevice(stored, "b", keys), "transfer");
  assert.equal(transfersDevice(stored, "b", { ...keys, auth: "X".repeat(22) }), "foreign");
  assert.equal(transfersDevice(stored, "b", { ...keys, p256dh: "Q".repeat(87) }), "foreign");
});
