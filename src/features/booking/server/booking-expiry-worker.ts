import { rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { websiteDb } from "@/server/db.server";
import { expireBookings } from "./booking-expiry.server";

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
try {
  do {
    try {
      const expired = await expireBookings();
      if (!once) writeFileSync(heartbeat, String(Date.now()), { mode: 0o600 });
      console.log(JSON.stringify({ event: "booking.expiry", expired }));
    } catch {
      // Keep failures visible without logging a query, credentials or booking details.
      console.error(JSON.stringify({ event: "booking.expiry.failed" }));
      if (once) process.exitCode = 1;
    }
    if (once || shutdown.signal.aborted) break;
    // ponytail: at most 50 bookings/minute per worker; increase batches after measuring backlog.
    await setTimeout(60_000, undefined, { signal: shutdown.signal }).catch((error: unknown) => {
      if (!shutdown.signal.aborted) throw error;
    });
  } while (!shutdown.signal.aborted);
} finally {
  rmSync(heartbeat, { force: true });
  await websiteDb().$disconnect();
}
