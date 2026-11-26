import { rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { websiteDb } from "@/server/db.server";
import { expireBookings } from "./booking-expiry.server";
import { deliverNotifications } from "./delivery.server";
import { pruneHistory } from "@/server/retention.server";

// The booking worker: expires unanswered invitations every minute and delivers
// notifications (email, Web Push, event reminders) every 15 seconds. The entry point
// keeps its name so existing deployments and health checks continue to work. Once an hour it
// also prunes notification and audit history past the retention window.
const heartbeat = join(tmpdir(), "hsulab-booking-expiry-heartbeat");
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
const shutdown = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => shutdown.abort());
rmSync(heartbeat, { force: true });
let lastExpiry = 0;
let lastPrune = 0;
try {
  do {
    try {
      let expired: number | null = null;
      if (once || Date.now() - lastExpiry >= 60_000) {
        expired = await expireBookings();
        lastExpiry = Date.now();
      }
      const delivered = await deliverNotifications();
      if (!once && Date.now() - lastPrune >= 3_600_000) {
        lastPrune = Date.now();
        const pruned = await pruneHistory().catch(() => null);
        if (pruned && (pruned.notifications || pruned.audits))
          console.log(JSON.stringify({ event: "history.pruned", ...pruned }));
      }
      // One heartbeat per completed tick, written before the tick is reported.
      if (!once) writeFileSync(heartbeat, String(Date.now()), { mode: 0o600 });
      if (expired !== null) console.log(JSON.stringify({ event: "booking.expiry", expired }));
      if (delivered.reminders || delivered.email || delivered.push)
        console.log(JSON.stringify({ event: "notification.delivery", ...delivered }));
    } catch {
      // Keep failures visible without logging a query, credentials or booking details.
      console.error(JSON.stringify({ event: "booking.expiry.failed" }));
      if (once) process.exitCode = 1;
    }
    if (once || shutdown.signal.aborted) break;
    await setTimeout(15_000, undefined, { signal: shutdown.signal }).catch((error: unknown) => {
      if (!shutdown.signal.aborted) throw error;
    });
  } while (!shutdown.signal.aborted);
} finally {
  rmSync(heartbeat, { force: true });
  await websiteDb().$disconnect();
}
