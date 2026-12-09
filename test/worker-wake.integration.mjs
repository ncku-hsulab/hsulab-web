import { testDbPort } from "./local-db.mjs";
// The background worker's database side: NOTIFY wakes per job, job leases between two workers,
// the next-due reads, and the tables that skip the WAL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { websiteDb } from "../src/server/db.server.ts";
import { PgBus } from "../src/server/realtime/bus.server.ts";
import { nextDeliveryAt } from "../src/features/notifications/server/delivery.server.ts";
import { msUntilNextExpiry } from "../src/features/booking/server/booking-expiry.server.ts";
import {
  databaseLease,
  WORKER_CHANNEL,
} from "../src/features/booking/server/worker-lease.server.ts";

const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(dbUrl.hostname));
assert.equal(dbUrl.port, testDbPort, "fixture writes are restricted to the local/CI website DB");
const db = websiteDb();
const memberId = randomUUID();
const bus = new PgBus(dbUrl.href, [WORKER_CHANNEL], { log: () => undefined });
const heard = [];
bus.subscribe(WORKER_CHANNEL, (job) => heard.push(job));

after(async () => {
  await bus.stop();
  await db.notification.deleteMany({ where: { recipientId: memberId } });
  await db.memberEvent.deleteMany({ where: { memberId } });
  await db.member.deleteMany({ where: { id: memberId } });
  await db.$disconnect();
});

async function heardJob(job, ms = 3000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const at = heard.indexOf(job);
    if (at >= 0) return heard.splice(at, 1)[0];
    await pause(25);
  }
  assert.fail(`no ${job} wake within ${ms} ms (heard ${heard.join(",") || "nothing"})`);
}

test("writes wake the worker's job after commit, and a rollback wakes nothing", async () => {
  bus.start();
  for (let i = 0; i < 100 && !bus.listening; i++) await pause(50);
  assert.ok(bus.listening);
  await db.member.create({ data: { id: memberId, displayName: "Worker fixture" } });
  heard.length = 0;

  // Queued email or push deliveries: `deliver` (inserted settled, so no worker sends it).
  const notification = await db.notification.create({
    data: {
      recipientId: memberId,
      topic: "test.wake",
      category: "test",
      subjectType: "test",
      subjectId: randomUUID(),
      url: "/workspace",
      dedupeKey: randomUUID(),
    },
  });
  await db.notificationDelivery.create({
    data: { notificationId: notification.id, channel: "EMAIL", state: "SKIPPED" },
  });
  await heardJob("deliver");

  // A calendar entry: `reminders`.
  const startsAt = new Date(Date.now() + 86400_000);
  const event = await db.memberEvent.create({
    data: {
      memberId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 3600_000),
      timeZone: "Asia/Taipei",
      alerts: [10],
    },
  });
  await heardJob("reminders");
  await db.memberEvent.update({ where: { id: event.id }, data: { alerts: [30] } });
  await heardJob("reminders");

  // Rolled back: no wake.
  heard.length = 0;
  await assert.rejects(
    db.$transaction(async (tx) => {
      await tx.memberEvent.update({ where: { id: event.id }, data: { alerts: [60] } });
      throw new Error("rollback");
    }),
  );
  await pause(300);
  assert.deepEqual(heard, []);
});

test("one worker holds a job's lease until it releases it or the lease runs out", async () => {
  const job = `test-${randomUUID().slice(0, 8)}`;
  const first = databaseLease("pod-a:1");
  const second = databaseLease("pod-b:1");
  try {
    assert.equal(await first.acquire(job, 60_000), true);
    assert.equal(await second.acquire(job, 60_000), false, "held by the other worker");
    assert.equal(await first.acquire(job, 60_000), true, "the holder renews its own lease");
    await first.release(job);
    assert.equal(await second.acquire(job, 200), true, "released: the next worker takes it");
    assert.equal(await first.acquire(job, 60_000), false);
    await pause(300);
    assert.equal(await first.acquire(job, 60_000), true, "a lease that ran out is free");
    await second.release(job);
    assert.equal(await second.acquire(job, 60_000), false, "only the holder releases it");
  } finally {
    await db.workerLease.deleteMany({ where: { name: job } });
  }
});

test("the next-due reads, the partial index and the unlogged tables", async () => {
  const next = await nextDeliveryAt();
  assert.ok(next === null || next instanceof Date);
  const ms = await msUntilNextExpiry();
  assert.ok(ms === null || (typeof ms === "number" && ms >= 0));

  const persistence = Object.fromEntries(
    (
      await db.$queryRaw`SELECT relname::text, relpersistence::text FROM pg_class
        WHERE relname IN ('WorkerLease', 'RealtimeEvent', 'RealtimeEvent_id_seq',
          'NotificationDelivery', 'Notification')`
    ).map((row) => [row.relname, row.relpersistence]),
  );
  assert.deepEqual(persistence, {
    WorkerLease: "u",
    RealtimeEvent: "u",
    // Ids never repeat after a crash, so resume and the hub's last id stay right.
    RealtimeEvent_id_seq: "p",
    NotificationDelivery: "p",
    Notification: "p",
  });
  const [index] = await db.$queryRaw`
    SELECT pg_get_indexdef('"NotificationDelivery_state_nextAt_idx"'::regclass) AS def`;
  assert.match(index.def, /WHERE \(state = 'PENDING'/);
});
