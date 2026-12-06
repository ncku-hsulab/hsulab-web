import { hostname } from "node:os";
import { websiteDb } from "@/server/db.server";
import type { JobLease } from "./worker-jobs";

/**
 * The channel the database wakes the worker on; the payload is a job name. Statement triggers
 * (migration 202612060002) notify at commit: `deliver` when deliveries are queued, `reminders`
 * when calendar entries change, `expire` when invitations are written.
 */
export const WORKER_CHANNEL = "website_worker";

/**
 * Job leases in `WorkerLease`: one worker runs a job at a time (a rollout briefly runs two
 * pods). The holder is the pod and process, so a restarted container reclaims its own lease at
 * once and another pod waits for it to be released or to run out. Times are database time.
 */
export function databaseLease(holder = `${hostname()}:${process.pid}`): JobLease {
  return {
    async acquire(name, ms) {
      const rows = await websiteDb().$queryRaw<{ name: string }[]>`
        INSERT INTO "WorkerLease" (name, holder, until)
        VALUES (${name}, ${holder}, CURRENT_TIMESTAMP + make_interval(secs => ${ms / 1000}))
        ON CONFLICT (name) DO UPDATE SET holder = EXCLUDED.holder, until = EXCLUDED.until
        WHERE "WorkerLease".until <= CURRENT_TIMESTAMP OR "WorkerLease".holder = EXCLUDED.holder
        RETURNING name`;
      return rows.length === 1;
    },
    async release(name) {
      await websiteDb().$executeRaw`
        UPDATE "WorkerLease" SET until = CURRENT_TIMESTAMP
        WHERE name = ${name} AND holder = ${holder}`;
    },
  };
}
