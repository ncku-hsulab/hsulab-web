import assert from "node:assert/strict";
import { test } from "node:test";
import { createJobScheduler, safeErrorFields } from "../src/features/booking/server/worker-jobs.ts";

test("a failing job is logged safely and does not stop the other jobs", async () => {
  let clock = 0;
  const now = () => clock;
  const runs = [];
  let expireFails = true;
  const secret = "postgres://user:secret@db/website";
  const jobs = [
    {
      name: "expire",
      everyMs: 60_000,
      retryMs: 15_000,
      failureEvent: "booking.expiry.failed",
      run: async () => {
        runs.push("expire");
        if (expireFails)
          throw Object.assign(new Error(`connect ${secret}`), { code: "ECONNREFUSED" });
        return { log: { event: "booking.expiry", expired: 0 } };
      },
    },
    {
      name: "deliver",
      everyMs: 15_000,
      failureEvent: "notification.delivery.failed",
      run: async () => {
        runs.push("deliver");
        return { log: null };
      },
    },
    {
      name: "prune",
      everyMs: 3_600_000,
      failureEvent: "history.prune.failed",
      inOnce: false,
      affectsHealth: false,
      run: async () => {
        runs.push("prune");
        throw new TypeError("bad");
      },
    },
  ];
  const scheduler = createJobScheduler(jobs);

  let result = await scheduler.tick({ now });
  assert.deepEqual(runs, ["expire", "deliver", "prune"], "later jobs still run");
  assert.equal(result.healthy, false);
  assert.deepEqual(result.failed, ["expire", "prune"]);
  assert.deepEqual(result.lines, [
    {
      stream: "err",
      line: { event: "booking.expiry.failed", error: "Error", code: "ECONNREFUSED" },
    },
    { stream: "err", line: { event: "history.prune.failed", error: "TypeError" } },
  ]);
  assert.ok(!JSON.stringify(result.lines).includes("secret"), "messages are never logged");

  runs.length = 0;
  clock = 15_000;
  expireFails = false;
  result = await scheduler.tick({ now });
  assert.deepEqual(runs, ["expire", "deliver"], "each job keeps its own retry and interval");
  assert.deepEqual(
    result,
    {
      healthy: true,
      failed: [],
      lines: [{ stream: "out", line: { event: "booking.expiry", expired: 0 } }],
    },
    "prune failures do not affect health",
  );

  runs.length = 0;
  clock = 30_000;
  await scheduler.tick({ now });
  assert.deepEqual(runs, ["deliver"], "expire waits its minute after a success");

  runs.length = 0;
  await scheduler.tick({ once: true, now });
  assert.deepEqual(runs, ["expire", "deliver"], "--once runs every job except pruning");
});

test("due times, wakes and leases decide when a job runs", async () => {
  let clock = 0;
  const now = () => clock;
  const runs = [];
  let dueAt = null;
  const held = new Set();
  const lease = {
    acquire: async (name) => !held.has(name),
    release: async () => undefined,
  };
  const scheduler = createJobScheduler(
    [
      {
        name: "deliver",
        everyMs: 60_000,
        wakeable: true,
        failureEvent: "notification.delivery.failed",
        run: async () => {
          runs.push("deliver");
          return { log: null, nextDueAt: dueAt };
        },
      },
      {
        name: "prune",
        everyMs: 3_600_000,
        failureEvent: "history.prune.failed",
        run: async () => {
          runs.push("prune");
          return { log: null };
        },
      },
    ],
    { lease, now, minGapMs: 1_000 },
  );
  await scheduler.tick();
  assert.deepEqual(runs, ["deliver", "prune"]);
  assert.equal(scheduler.msUntilNext(), 60_000, "nothing due: the fallback minute");

  runs.length = 0;
  dueAt = 10_000;
  scheduler.wake("deliver");
  scheduler.wake("prune");
  assert.equal(scheduler.msUntilNext(), 0, "a wake runs the job at once");
  await scheduler.tick();
  assert.deepEqual(runs, ["deliver"], "only wakeable jobs wake");
  assert.equal(scheduler.msUntilNext(), 10_000, "then at the due time it reported");

  runs.length = 0;
  dueAt = -5;
  clock = 10_000;
  await scheduler.tick();
  assert.equal(scheduler.msUntilNext(), 1_000, "an overdue time waits the minimum gap");
  dueAt = 999_999;
  clock = 11_000;
  await scheduler.tick();
  assert.equal(scheduler.msUntilNext(), 60_000, "a far due time still runs within the minute");

  runs.length = 0;
  held.add("deliver");
  scheduler.wakeAll();
  const result = await scheduler.tick();
  assert.deepEqual(runs, [], "another worker holds the lease");
  assert.equal(result.healthy, true, "a held lease is not a failure");
  assert.equal(scheduler.msUntilNext(), 60_000);

  // A wake resolves a pending wait at once.
  const started = Date.now();
  const waiting = scheduler.wait(30_000);
  scheduler.wake("deliver");
  await waiting;
  assert.ok(Date.now() - started < 1_000);
  const aborted = new AbortController();
  const stopped = scheduler.wait(30_000, aborted.signal);
  aborted.abort();
  await stopped;
});

test("a wake during a run runs the job again after it", async () => {
  let scheduler;
  let runs = 0;
  scheduler = createJobScheduler([
    {
      name: "deliver",
      everyMs: 60_000,
      wakeable: true,
      failureEvent: "notification.delivery.failed",
      run: async () => {
        if (++runs === 1) scheduler.wake("deliver");
        return { log: null, nextDueAt: null };
      },
    },
  ]);
  await scheduler.tick();
  assert.equal(scheduler.msUntilNext(), 0);
  await scheduler.tick();
  assert.equal(runs, 2);
  assert.ok(scheduler.msUntilNext() > 59_000);
});

test("error fields keep only a safe class and code", () => {
  assert.deepEqual(safeErrorFields("text"), { error: "string" });
  assert.deepEqual(
    safeErrorFields(
      Object.assign(new Error("x"), {
        name: "PrismaClientInitializationError",
        errorCode: "P1001",
      }),
    ),
    { error: "PrismaClientInitializationError", code: "P1001" },
  );
  assert.deepEqual(
    safeErrorFields(
      new Error("wrapped", { cause: Object.assign(new Error("y"), { code: "ECONNRESET" }) }),
    ),
    { error: "Error", code: "ECONNRESET" },
  );
  assert.deepEqual(
    safeErrorFields(Object.assign(new Error("x"), { code: "user@hsulab.test is invalid" })),
    { error: "Error" },
    "free-form codes are dropped",
  );
});
