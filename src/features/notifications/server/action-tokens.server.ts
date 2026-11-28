import { createHash, randomBytes } from "node:crypto";
import { websiteDb } from "@/server/db.server";
import { identityStatusSelect, isActiveIdentity } from "@/features/auth/lib/identity-status";

/**
 * One-time tokens for push action buttons. The raw token only travels in the encrypted
 * push payload; the database keeps its SHA-256. A token is spent by its first use, for
 * whichever of its actions, and every other token of that notification is spent with it.
 */

/** How long a push's buttons stay usable at most; the action's own checks still apply. */
export const actionTokenLifetimeMs = 3 * 86_400_000;

export const hashActionToken = (token: string) => createHash("sha256").update(token).digest("hex");
/** 256 random bits, base64url (43 characters). */
export const isActionTokenShape = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);

export async function issueActionToken(
  notificationId: string,
  actions: readonly string[],
  now = new Date(),
) {
  const token = randomBytes(32).toString("base64url");
  await websiteDb().notificationActionToken.create({
    data: {
      notificationId,
      tokenHash: hashActionToken(token),
      actions: [...actions],
      expiresAt: new Date(now.getTime() + actionTokenLifetimeMs),
    },
  });
  return token;
}

export type SpentToken = {
  notificationId: string;
  recipientId: string;
  topic: string;
  subjectType: string;
  subjectId: string;
  /** Site-relative deep link. */
  url: string;
  /** Still bound to a central account Portal has not reported gone. */
  recipientActive: boolean;
};

/**
 * Spends the token for `action` if it is unused, unexpired and allows that action.
 * Atomic: of two concurrent uses exactly one gets the notification back.
 */
export async function spendActionToken(
  token: string,
  action: string,
  now = new Date(),
): Promise<SpentToken | null> {
  if (!isActionTokenShape(token)) return null;
  const db = websiteDb();
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ notificationId: string }[]>`
      UPDATE "NotificationActionToken" SET "usedAt" = ${now}
      WHERE "tokenHash" = ${hashActionToken(token)} AND "usedAt" IS NULL
        AND "expiresAt" > ${now} AND ${action} = ANY("actions")
      RETURNING "notificationId"`;
    const spent = rows[0];
    if (!spent) return null;
    await tx.notificationActionToken.updateMany({
      where: { notificationId: spent.notificationId, usedAt: null },
      data: { usedAt: now },
    });
    const notification = await tx.notification.findUnique({
      where: { id: spent.notificationId },
      select: {
        recipientId: true,
        topic: true,
        subjectType: true,
        subjectId: true,
        url: true,
        recipient: { select: identityStatusSelect },
      },
    });
    if (!notification) return null;
    const { recipient, ...rest } = notification;
    return {
      notificationId: spent.notificationId,
      ...rest,
      recipientActive: isActiveIdentity(recipient),
    };
  });
}
