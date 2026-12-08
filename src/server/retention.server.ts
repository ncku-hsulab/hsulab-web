import { websiteDb } from "@/server/db.server";

/** Notifications are kept 30 days; content itself is never pruned here. */
export const HISTORY_RETENTION_DAYS = 30;
/** The activity log (操作紀錄) is kept 60 days. */
export const AUDIT_RETENTION_DAYS = 60;
/** Realtime events only serve the 10-minute resume window (docs/realtime.md). */
export const REALTIME_EVENT_MS = 15 * 60 * 1000;

export type BatchLimits = { batchRows?: number; maxBatches?: number; pauseMs?: number };

/**
 * Deletes realtime events older than the window in batches, so a backlog never becomes one
 * long statement holding locks; what is left goes in the next (hourly) run. Returns the count.
 */
export async function pruneRealtimeEvents(
  now = new Date(),
  { batchRows = 5_000, maxBatches = 20, pauseMs = 50 }: BatchLimits = {},
) {
  const db = websiteDb();
  const before = new Date(now.getTime() - REALTIME_EVENT_MS);
  let removed = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    const count = await db.$executeRaw`
      DELETE FROM "RealtimeEvent" WHERE id IN (
        SELECT id FROM "RealtimeEvent" WHERE "createdAt" < ${before}
        ORDER BY id LIMIT ${batchRows}
      )`;
    removed += count;
    if (count < batchRows) break;
    if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return removed;
}
// How a member profile came to exist; the member admin shows it, so these entries stay.
const ACCOUNT_ORIGIN_ACTIONS = [
  "create",
  "operator-create",
  "auto-create",
  "link",
  "merge-account",
];

/**
 * Deletes delivered notifications and audit entries older than the retention window, so the
 * database grows with content rather than with time. Notifications still waiting for email or
 * Web Push delivery are kept until delivery settles.
 */
export async function pruneHistory(now = new Date()) {
  const db = websiteDb();
  const before = new Date(now.getTime() - HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  // Deliveries and action tokens go with their notification.
  const notifications = await db.notification.deleteMany({
    where: {
      createdAt: { lt: before },
      deliveries: { none: { state: "PENDING" } },
      OR: [{ activeUntil: null }, { activeUntil: { lt: before } }],
    },
  });
  // Spent or expired push action tokens are useless; drop them early.
  await db.notificationActionToken.deleteMany({
    where: { OR: [{ usedAt: { lt: before } }, { expiresAt: { lt: now } }] },
  });
  const realtimeEvents = await pruneRealtimeEvents(now);
  const auditBefore = new Date(now.getTime() - AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const audits = await db.contentAudit.deleteMany({
    where: { createdAt: { lt: auditBefore }, action: { notIn: ACCOUNT_ORIGIN_ACTIONS } },
  });
  return { notifications: notifications.count, audits: audits.count, realtimeEvents };
}
