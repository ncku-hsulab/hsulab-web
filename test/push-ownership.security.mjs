import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { websiteDb } from "../src/server/db.server.ts";
import {
  savePushSubscription,
  removePushSubscription,
} from "../src/features/notifications/server/preferences.server.ts";

// Manual security regression; never sends a push notification.
// bun run test:security (part of `mise run ci`)
// Foreign writes are rejected unless the browser's keys match; the owner can still update.
const url = new URL(process.env.DATABASE_URL ?? "");
assert.equal(url.host, `127.0.0.1:${testDbPort}`, "Use only the local website database");
const db = websiteDb();
const ids = [randomUUID(), randomUUID()];
const endpoint = `https://fcm.googleapis.com/security-audit-${randomUUID()}`;
try {
  await db.member.createMany({
    data: ids.map((id) => ({ id, displayName: "Security audit fixture", isListed: false })),
  });
  await savePushSubscription(ids[0], {
    endpoint,
    p256dh: "A".repeat(87),
    auth: "B".repeat(22),
    label: "Owner",
  });
  try {
    await savePushSubscription(ids[1], {
      endpoint,
      p256dh: "C".repeat(87),
      auth: "D".repeat(22),
      label: "Other member",
    });
  } catch (error) {
    if (error?.code !== "FORBIDDEN" && error?.code !== "CONFLICT") throw error;
  }
  const stored = await db.pushSubscription.findUniqueOrThrow({ where: { endpoint } });
  assert.equal(
    stored.memberId,
    ids[0],
    "Knowing an endpoint must not allow cross-account ownership changes",
  );
  assert.equal(stored.p256dh, "A".repeat(87), "Another member must not replace the device key");
  await removePushSubscription(ids[1], endpoint);
  assert.equal(
    await db.pushSubscription.count({ where: { endpoint } }),
    1,
    "Foreign deletion must not remove the owner's subscription",
  );
  await savePushSubscription(ids[0], {
    endpoint,
    p256dh: "E".repeat(87),
    auth: "F".repeat(22),
    label: "Owner update",
  });
  const updated = await db.pushSubscription.findUniqueOrThrow({ where: { endpoint } });
  assert.equal(updated.memberId, ids[0]);
  assert.equal(updated.p256dh, "E".repeat(87));
  // The same browser signed in as someone else hands over the same subscription and keys:
  // the device follows the new member and the previous one stops receiving on it.
  await savePushSubscription(ids[1], {
    endpoint,
    p256dh: "E".repeat(87),
    auth: "F".repeat(22),
    label: "Same browser, next member",
  });
  const moved = await db.pushSubscription.findUniqueOrThrow({ where: { endpoint } });
  assert.equal(moved.memberId, ids[1]);
  assert.equal(await db.pushSubscription.count({ where: { memberId: ids[0] } }), 0);
} finally {
  await db.pushSubscription.deleteMany({ where: { endpoint } });
  await db.member.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
