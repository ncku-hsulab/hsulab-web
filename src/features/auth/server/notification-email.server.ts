import { z } from "zod";
import { websiteDb } from "@/server/db.server";

// Only call with UserInfo from the configured issuer after subject validation.
// observedAt is the start of that request, not the time the address was verified.
// ponytail: request-time ordering only; offline changes still need central event versions.
export async function syncNotificationEmail(
  issuer: string,
  subject: string,
  info: { email?: unknown; email_verified?: unknown },
  observedAt: Date,
) {
  const parsed = z.email().max(254).safeParse(info.email);
  const email = info.email_verified === true && parsed.success ? parsed.data : null;
  // Update only the private snapshot: Prisma's @updatedAt would mark the public
  // profile as edited. Bound SQL parameters and the timestamp guard also reject
  // a delayed older response and a binding removed while UserInfo was in flight.
  // An unchanged address is not rewritten, so routine identity checks cost no row write.
  // A delayed older answer can then still land after a newer unchanged one, but only when
  // the address changed while it was in flight, and the next UserInfo check corrects it.
  return websiteDb().$executeRaw`
    UPDATE "Member" SET "notificationEmail" = ${email},
      "notificationEmailObservedAt" = ${observedAt}
    WHERE "centralIssuer" = ${issuer} AND "centralSubject" = ${subject}
      AND ("notificationEmailObservedAt" IS NULL OR "notificationEmailObservedAt" < ${observedAt})
      AND ("notificationEmailObservedAt" IS NULL OR "notificationEmail" IS DISTINCT FROM ${email})
  `;
}
