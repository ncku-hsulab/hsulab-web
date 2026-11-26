import { websiteDb } from "@/server/db.server";

/** Notifications and audit history are kept 30 days; content itself is never pruned here. */
export const HISTORY_RETENTION_DAYS = 30;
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
  const notifications = await db.notificationOutbox.deleteMany({
    where: {
      createdAt: { lt: before },
      emailState: { not: "PENDING" },
      pushState: { not: "PENDING" },
      OR: [{ occurrenceEnd: null }, { occurrenceEnd: { lt: before } }],
    },
  });
  const audits = await db.contentAudit.deleteMany({
    where: { createdAt: { lt: before }, action: { notIn: ACCOUNT_ORIGIN_ACTIONS } },
  });
  return { notifications: notifications.count, audits: audits.count };
}
