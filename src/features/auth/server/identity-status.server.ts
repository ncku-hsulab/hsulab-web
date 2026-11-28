import { websiteDb } from "@/server/db.server";

// Raw SQL so the public profile's updatedAt is untouched; rows already in the wanted state
// are not rewritten, so routine identity checks cost no row write.

/**
 * Portal reported the account gone (directory no longer lists it, or a verified UserInfo
 * without website roles). Not for a rejected token: logout, an email change or an expired
 * refresh token reject tokens too, and those people keep their notifications.
 */
export async function markIdentityRevoked(issuer: string, subject: string, at: Date) {
  return websiteDb().$executeRaw`
    UPDATE "Member" SET "identityRevokedAt" = ${at}
    WHERE "centralIssuer" = ${issuer} AND "centralSubject" = ${subject}
      AND "identityRevokedAt" IS NULL
  `;
}

/** A verified sign-in with website roles shows the account is live again. */
export async function clearIdentityRevoked(issuer: string, subject: string) {
  return websiteDb().$executeRaw`
    UPDATE "Member" SET "identityRevokedAt" = NULL
    WHERE "centralIssuer" = ${issuer} AND "centralSubject" = ${subject}
      AND "identityRevokedAt" IS NOT NULL
  `;
}
