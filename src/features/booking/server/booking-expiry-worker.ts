import { rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { websiteDb } from "@/server/db.server";
import { PgBus } from "@/server/realtime/bus.server";
import { pruneHistory } from "@/server/retention.server";
import { collectContentImages } from "@/features/rich-text/server/content-image-gc.server";
import { expireBookings, msUntilNextExpiry } from "./booking-expiry.server";
import {
  deliverNotifications,
  nextDeliveryAt,
} from "@/features/notifications/server/delivery.server";
import { queueReminders } from "./reminders.server";
import { createJobScheduler, type WorkerJob } from "./worker-jobs";
import { databaseLease, WORKER_CHANNEL } from "./worker-lease.server";

// The booking worker runs five jobs: expiring unanswered invitations at their deadlines,
// queueing event reminders when their alerts fire, delivering notifications by email and Web
// Push as soon as they are queued, pruning notification and audit history past the retention
// window (hourly), and deleting content images no item has used for 24 hours (every 15
// minutes; needs the S3_* settings). The database wakes the first three over LISTEN/NOTIFY
// (WORKER_CHANNEL); each also runs at least once a minute in case a wake is lost. A lease per
// job keeps a second worker (a rollout) from running it at the same time. The entry point
// keeps its name so existing deployments and health checks continue to work.
const heartbeat = join(tmpdir(), "hsulab-booking-expiry-heartbeat");
/** The fallback for woken jobs, and the retry after a failure. */
const fallbackMs = 60_000;
const retryMs = 15_000;
/** The loop comes round at least this often, so the heartbeat stays fresh. */
const maxSleepMs = 30_000;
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
    everyMs: fallbackMs,
    retryMs,
    wakeable: true,
    failureEvent: "booking.expiry.failed",
    run: async () => {
      const expired = await expireBookings();
      const ms = await msUntilNextExpiry();
      // A little past the deadline: the expiry compares against database time.
      return {
        log: expired ? { event: "booking.expiry", expired } : null,
        nextDueAt: ms === null ? null : Date.now() + ms + 50,
      };
    },
  },
  {
    name: "reminders",
    everyMs: fallbackMs,
    retryMs,
    wakeable: true,
    failureEvent: "notification.reminders.failed",
    run: async () => {
      // Looks one fallback ahead, so the next alert is known before the next fallback run.
      const { created, nextAt } = await queueReminders(new Date(), fallbackMs + retryMs);
      return {
        log: created ? { event: "notification.reminders", reminders: created } : null,
        nextDueAt: nextAt === null ? null : nextAt + 25,
      };
    },
  },
  {
    name: "deliver",
    everyMs: fallbackMs,
    retryMs,
    wakeable: true,
    failureEvent: "notification.delivery.failed",
    run: async () => {
      const delivered = await deliverNotifications();
      const next = await nextDeliveryAt();
      return {
        log:
          delivered.email || delivered.push
            ? { event: "notification.delivery", ...delivered }
            : null,
        nextDueAt: next ? next.getTime() + 25 : null,
      };
    },
  },
  {
    name: "prune",
    everyMs: 3_600_000,
    failureEvent: "history.prune.failed",
    inOnce: false,
    // Retention can wait an hour; it does not decide whether the worker is alive.
    affectsHealth: false,
    leaseMs: 15 * 60_000,
    run: async () => {
      const pruned = await pruneHistory();
      return {
        log:
          pruned.notifications || pruned.audits || pruned.realtimeEvents
            ? { event: "history.pruned", ...pruned }
            : null,
      };
    },
  },
  {
    name: "content-images",
    everyMs: 900_000,
    failureEvent: "content.images.gc.failed",
    inOnce: false,
    affectsHealth: false,
    leaseMs: 15 * 60_000,
    run: async () => {
      const collected = await collectContentImages();
      return {
        log: collected.deleted ? { event: "content.images.collected", ...collected } : null,
      };
    },
  },
];

const scheduler = createJobScheduler(jobs, { lease: databaseLease() });
const shutdown = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => shutdown.abort());
// Wakes from the database. While the listener is down the jobs fall back to their minute; when
// it comes back, every woken job runs once in case a wake was missed.
const bus = once
  ? null
  : new PgBus(process.env.DATABASE_URL ?? "", [WORKER_CHANNEL], {
      applicationName: "website-worker-wake",
      // Its messages can name hosts or users; log only the state.
      log: (message) =>
        console.error(
          JSON.stringify({
            event: "worker.wake.listener",
            state: message.includes("is back")
              ? "back"
              : message.includes("lost its connection")
                ? "lost"
                : "handler_failed",
          }),
        ),
    });
bus?.subscribe(WORKER_CHANNEL, (job) => scheduler.wake(job));
bus?.onConnectionChange((up) => {
  if (up) scheduler.wakeAll();
});
bus?.start();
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
    await scheduler.wait(maxSleepMs, shutdown.signal);
  } while (!shutdown.signal.aborted);
} finally {
  rmSync(heartbeat, { force: true });
  await bus?.stop();
  await websiteDb().$disconnect();
}
