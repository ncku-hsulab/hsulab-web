import { rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { websiteDb } from "@/server/db.server";
import { pruneHistory } from "@/server/retention.server";
import { collectContentImages } from "@/features/rich-text/server/content-image-gc.server";
import { expireBookings } from "./booking-expiry.server";
import { deliverNotifications } from "@/features/notifications/server/delivery.server";
import { queueReminders } from "./reminders.server";
import { createJobScheduler, type WorkerJob } from "./worker-jobs";

// The booking worker runs five jobs on their own schedules: expiring unanswered
// invitations (every minute), queueing due event reminders and delivering notifications
// by email and Web Push (every 15 seconds), pruning notification and audit history
// past the retention window (hourly), and deleting content images no item has used for
// 24 hours (every 15 minutes; needs the S3_* settings). The entry point keeps its name so existing
// deployments and health checks continue to work.
const heartbeat = join(tmpdir(), "hsulab-booking-expiry-heartbeat");
const tickMs = 15_000;
const once = process.argv.slice(2).includes("--once");
if (
  process.argv.length > 3 ||
  process.argv.slice(2).some((arg) => !["--once", "--healthcheck"].includes(arg))
)
  throw new Error("Usage: booking-expiry-worker [--once | --healthcheck]");
if (process.argv[2] === "--healthcheck") {
  try {
    const age = Date.now() - Math.floor(statSync(heartbeat).mtimeMs);
    process.exit(age >= 0 && age < 120_000 ? 0 : 1);
  } catch {
    process.exit(1);
  }
}

const jobs: WorkerJob[] = [
  {
    name: "expire",
    everyMs: 60_000,
    retryMs: tickMs,
    failureEvent: "booking.expiry.failed",
    run: async () => ({ event: "booking.expiry", expired: await expireBookings() }),
  },
  {
    name: "reminders",
    everyMs: tickMs,
    failureEvent: "notification.reminders.failed",
    run: async () => {
      const reminders = await queueReminders();
      return reminders ? { event: "notification.reminders", reminders } : null;
    },
  },
  {
    name: "deliver",
    everyMs: tickMs,
    failureEvent: "notification.delivery.failed",
    run: async () => {
      const delivered = await deliverNotifications();
      return delivered.email || delivered.push
        ? { event: "notification.delivery", ...delivered }
        : null;
    },
  },
  {
    name: "prune",
    everyMs: 3_600_000,
    failureEvent: "history.prune.failed",
    inOnce: false,
    // Retention can wait an hour; it does not decide whether the worker is alive.
    affectsHealth: false,
    run: async () => {
      const pruned = await pruneHistory();
      return pruned.notifications || pruned.audits || pruned.realtimeEvents
        ? { event: "history.pruned", ...pruned }
        : null;
    },
  },
  {
    name: "content-images",
    everyMs: 900_000,
    failureEvent: "content.images.gc.failed",
    inOnce: false,
    affectsHealth: false,
    run: async () => {
      const collected = await collectContentImages();
      return collected.deleted ? { event: "content.images.collected", ...collected } : null;
    },
  },
];

const scheduler = createJobScheduler(jobs);
const shutdown = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => shutdown.abort());
rmSync(heartbeat, { force: true });
try {
  do {
    const { healthy, failed, lines } = await scheduler.tick({ once });
    // A heartbeat only while every health-relevant job's latest run succeeded, written
    // before the tick is reported.
    if (!once && healthy) writeFileSync(heartbeat, String(Date.now()), { mode: 0o600 });
    // Counts, job names and error classes only: no queries, credentials or booking details.
    for (const { stream, line } of lines)
      (stream === "out" ? console.log : console.error)(JSON.stringify(line));
    if (once) {
      if (failed.length) process.exitCode = 1;
      break;
    }
    if (shutdown.signal.aborted) break;
    await setTimeout(tickMs, undefined, { signal: shutdown.signal }).catch((error: unknown) => {
      if (!shutdown.signal.aborted) throw error;
    });
  } while (!shutdown.signal.aborted);
} finally {
  rmSync(heartbeat, { force: true });
  await websiteDb().$disconnect();
}
