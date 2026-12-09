import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { setTimeout } from "node:timers/promises";
import { after, test } from "node:test";
import pg from "pg";

// Every global expiry scan uses a fresh database, never the development database.
const originalUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(originalUrl.hostname));
assert.equal(originalUrl.port, testDbPort);
const name = `expiry_${randomUUID().replaceAll("-", "")}`;
const admin = new pg.Client({ connectionString: originalUrl.href });
await admin.connect();
await admin.query(`CREATE DATABASE "${name}"`);
const url = new URL(originalUrl);
url.pathname = `/${name}`;
process.env.DATABASE_URL = url.href;
const temporary = mkdtempSync(join(tmpdir(), "hsulab-expiry-test-"));
const env = { ...process.env, TMPDIR: temporary };
let db;
let worker;
after(async () => {
  try {
    if (worker && worker.exitCode === null) {
      const exited = once(worker, "exit");
      worker.kill("SIGTERM");
      await exited;
    }
    if (db) await db.$disconnect();
    await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  } finally {
    await admin.end();
    rmSync(temporary, { recursive: true, force: true });
  }
});
const migrated = spawnSync("bun", ["run", "db:migrate"], { env, encoding: "utf8" });
assert.equal(migrated.status, 0, migrated.stderr);
const { websiteDb } = await import("../src/server/db.server.ts");
const { expireBookings } = await import("../src/features/booking/server/booking-expiry.server.ts");
const { acceptBooking, listBookingHistory } =
  await import("../src/features/booking/server/booking.server.ts");
const { listBookingNotifications } =
  await import("../src/features/booking/server/booking-notifications.server.ts");
db = websiteDb();
const members = [randomUUID(), randomUUID()];
const [requesterId, recipientId] = members;
// One invitee per fixture; each invitation carries the deadline the worker checks.
const create = (options = {}) => {
  const expiresAt = options.expiresAt ?? new Date(Date.now() - 3600000);
  return db.booking.create({
    data: {
      id: randomUUID(),
      requestKey: randomUUID(),
      requesterId,
      purpose: "Expiry fixture",
      startsAt: new Date(Date.now() + 3 * 86400000),
      endsAt: new Date(Date.now() + 3 * 86400000 + 3600000),
      timeZone: "Asia/Taipei",
      ...options,
      expiresAt,
      participants: {
        create: {
          memberId: recipientId,
          invitedById: requesterId,
          expiresAt,
          response: options.status === "DECLINED" ? "DECLINED" : "PENDING",
        },
      },
    },
  });
};
const notifications = (id) =>
  db.notification.findMany({
    where: { subjectType: "booking", subjectId: id, topic: "booking.expired" },
  });

test("expiry workers commit notices atomically, skip locked rows and never race a successful acceptance", async () => {
  await db.member.createMany({
    data: members.map((id) => ({ id, displayName: "Expiry fixture" })),
  });
  const due = await create();
  await listBookingHistory(requesterId, new Date());
  await listBookingNotifications(recipientId);
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: due.id } })).status,
    "PENDING",
    "GET paths never perform expiry",
  );
  // A notification that cannot be written rolls the expiry back with it: state and
  // notices commit together or not at all (this test's own database).
  await db.$executeRawUnsafe(`CREATE FUNCTION refuse_notice() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'notification refused'; END $$ LANGUAGE plpgsql`);
  await db.$executeRawUnsafe(`CREATE TRIGGER refuse_notice BEFORE INSERT ON "Notification"
    FOR EACH ROW WHEN (NEW."subjectId" = '${due.id}') EXECUTE FUNCTION refuse_notice()`);
  await assert.rejects(expireBookings());
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: due.id } })).status,
    "PENDING",
    "notification failure rolls back the state change",
  );
  assert.equal(
    (await db.bookingParticipant.findFirstOrThrow({ where: { bookingId: due.id } })).response,
    "PENDING",
  );
  assert.equal((await notifications(due.id)).length, 0);
  await db.$executeRawUnsafe(`DROP TRIGGER refuse_notice ON "Notification"`);
  assert.equal(await expireBookings(), 1);
  assert.deepEqual(
    new Set((await notifications(due.id)).map((n) => n.recipientId)),
    new Set(members),
  );
  assert.equal(await expireBookings(), 0);
  assert.equal((await notifications(due.id)).length, 2);
  await assert.rejects(
    db.booking.update({ where: { id: due.id }, data: { confirmedAt: new Date() } }),
    "expired bookings retain the database timestamp invariant",
  );
  assert.equal(
    (await listBookingHistory(requesterId, new Date())).find((b) => b.id === due.id).status,
    "EXPIRED",
  );
  assert.equal(
    (await listBookingNotifications(recipientId)).notifications[0].booking.status,
    "EXPIRED",
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: due.id } }), 0);

  const future = await create({ expiresAt: new Date(Date.now() + 86400000) });
  const declined = await create({ status: "DECLINED" });
  await Promise.all([
    expireBookings(),
    acceptBooking({ bookingId: future.id, memberId: recipientId }),
  ]);
  await db.booking.update({
    where: { id: future.id },
    data: { expiresAt: new Date(Date.now() - 3600000) },
  });
  assert.equal(await expireBookings(), 0, "confirmed and declined rows are never expired");
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: declined.id } })).status,
    "DECLINED",
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: future.id } }), 2);

  // Its own slot: the invitee already accepted the overlapping `future` meeting above.
  const locked = await create({
    expiresAt: new Date(Date.now() + 86400000),
    startsAt: new Date(Date.now() + 5 * 86400000),
    endsAt: new Date(Date.now() + 5 * 86400000 + 3600000),
  });
  const lock = new pg.Client({ connectionString: url.href });
  await lock.connect();
  let decision;
  try {
    await lock.query("BEGIN");
    await lock.query(
      'UPDATE "BookingParticipant" SET "expiresAt"=CURRENT_TIMESTAMP-interval \'1 hour\' WHERE "bookingId"=$1',
      [locked.id],
    );
    decision = acceptBooking({ bookingId: locked.id, memberId: recipientId }).then(
      (booking) => ({ booking }),
      (error) => ({ error }),
    );
    // The accept transaction has read the old future deadline and now waits on
    // our row update. This forces the deadline boundary without a timing race.
    let waiting = false;
    for (let i = 0; i < 200; i++) {
      const check = await admin.query(
        "SELECT 1 FROM pg_stat_activity WHERE datname=$1 AND wait_event_type='Lock' AND query ILIKE '%UPDATE%Booking%'",
        [name],
      );
      if (check.rowCount) {
        waiting = true;
        break;
      }
      await setTimeout(10);
    }
    assert.ok(waiting, "accept must reach the locked update");
    assert.equal(await expireBookings(), 0, "another worker skips the locked due row");
    await lock.query("COMMIT");
    assert.equal((await decision).error?.code, "CONFLICT");
  } finally {
    await lock.query("ROLLBACK");
    await lock.end();
    if (decision) await decision;
  }
  assert.equal(await expireBookings(), 1);
  assert.equal(await db.memberEvent.count({ where: { bookingId: locked.id } }), 0);
  assert.equal((await notifications(locked.id)).length, 2);

  // More than one batch; multiple processes may claim disjoint locked rows.
  const batch = await Promise.all(Array.from({ length: 54 }, () => create()));
  assert.equal(await expireBookings(), 50);
  assert.equal(
    (await Promise.all(Array.from({ length: 6 }, () => expireBookings()))).reduce(
      (a, b) => a + b,
      0,
    ),
    4,
  );
  assert.equal(
    await db.notification.count({
      where: {
        subjectType: "booking",
        subjectId: { in: batch.map((b) => b.id) },
        topic: "booking.expired",
      },
    }),
    108,
  );

  const build = spawnSync(
    "bun",
    [
      "build",
      "src/features/booking/server/booking-expiry-worker.ts",
      "--target",
      "bun",
      "--packages",
      "external",
      "--outfile",
      "dist/workers/booking-expiry.mjs",
    ],
    { env, encoding: "utf8" },
  );
  assert.equal(build.status, 0, build.stderr);
  const cli = (...args) =>
    spawnSync("bun", ["dist/workers/booking-expiry.mjs", ...args], {
      env,
      encoding: "utf8",
      timeout: 15000,
    });
  const cliDue = await create();
  assert.equal(cli("--healthcheck").status, 1, "no successful tick means unhealthy");
  assert.equal(cli("--once").status, 0);
  assert.equal((await notifications(cliDue.id)).length, 2);
  assert.equal(cli("--invalid").status, 1);
  // The worker logs an expiry only when it expired something.
  const startDue = await create();
  worker = spawn("bun", ["dist/workers/booking-expiry.mjs"], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  worker.stdout.on("data", (chunk) => (output += String(chunk)));
  /** Waits for the worker's `count`-th expiry line. */
  const expiryLine = (count, ms) =>
    new Promise((resolve, reject) => {
      const started = Date.now();
      const poll = globalThis.setInterval(() => {
        if (output.split('"event":"booking.expiry"').length - 1 >= count) {
          globalThis.clearInterval(poll);
          resolve(Date.now() - started);
        } else if (worker.exitCode !== null || Date.now() - started > ms) {
          globalThis.clearInterval(poll);
          reject(new Error(`no expiry line ${count} (exit ${worker.exitCode})`));
        }
      }, 50);
    });
  await expiryLine(1, 10000);
  assert.equal((await notifications(startDue.id)).length, 2);
  assert.equal(cli("--healthcheck").status, 0);
  // An invitation written already past its deadline wakes the worker (NOTIFY), well inside
  // the minute it would otherwise wait.
  const woken = await create();
  assert.ok((await expiryLine(2, 5000)) < 5000);
  assert.equal((await notifications(woken.id)).length, 2);
  // A deadline a moment away: the worker sleeps until it, not until its next minute.
  const soon = await create({ expiresAt: new Date(Date.now() + 1500) });
  await expiryLine(3, 6000);
  assert.equal((await notifications(soon.id)).length, 2);
  const heartbeat = join(temporary, "hsulab-booking-expiry-heartbeat");
  utimesSync(heartbeat, new Date(Date.now() + 3600000), new Date(Date.now() + 3600000));
  assert.equal(cli("--healthcheck").status, 1, "future clock values cannot claim health");
  utimesSync(heartbeat, new Date(0), new Date(0));
  assert.equal(cli("--healthcheck").status, 1, "stale heartbeat cannot claim health");
  const exited = once(worker, "exit");
  worker.kill("SIGTERM");
  assert.equal((await exited)[0], 0, "shutdown interrupts the minute timer cleanly");
  assert.equal(cli("--healthcheck").status, 1);
  const unavailable = new URL(url);
  unavailable.port = "1";
  const failed = spawnSync("bun", ["dist/workers/booking-expiry.mjs", "--once"], {
    env: { ...env, DATABASE_URL: unavailable.href },
    encoding: "utf8",
    timeout: 15000,
  });
  assert.equal(failed.status, 1);
  assert.ok(failed.stderr.includes('"event":"booking.expiry.failed"'));
  assert.ok(!failed.stderr.includes(originalUrl.password), "failures must not log credentials");
});
