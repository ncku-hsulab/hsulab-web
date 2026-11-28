import type { Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import { activeIdentityWhere } from "@/features/auth/lib/identity-status";

/**
 * Who receives administrator notifications (membership, system), from the role snapshot
 * taken at each verified sign-in (`Member.notifyLevel`). Recipient choice only: nothing
 * here grants access, and every page and action still checks the live session's roles.
 * A snapshot older than 30 days counts as unknown, so a demoted or departed administrator
 * stops receiving these within a month even without signing in again.
 */
export const notifyLevelMaxAgeMs = 30 * 86_400_000;

type Db = Pick<Prisma.TransactionClient, "member">;

async function membersAtLeast(db: Db, levels: WebsiteLevel[], now: Date) {
  const rows = await db.member.findMany({
    where: {
      notifyLevel: { in: levels },
      notifyLevelObservedAt: { gte: new Date(now.getTime() - notifyLevelMaxAgeMs) },
      // Only profiles still bound to a central account that Portal has not reported gone.
      ...activeIdentityWhere,
    },
    select: { id: true },
    orderBy: { id: "asc" },
    take: 200,
  });
  return rows.map((row) => row.id);
}

export const siteAdminIds = (db: Db, now = new Date()) => membersAtLeast(db, ["admin"], now);
export const siteEditorIds = (db: Db, now = new Date()) =>
  membersAtLeast(db, ["admin", "editor"], now);

/**
 * Records the level seen at a verified sign-in (null: no website role any more). Raw SQL so
 * the public profile's updatedAt is untouched; an unchanged level is rewritten at most once
 * a day, so routine identity checks cost no row write.
 */
export async function syncNotifyLevel(
  issuer: string,
  subject: string,
  level: WebsiteLevel | null,
  observedAt: Date,
) {
  const stale = new Date(observedAt.getTime() - 86_400_000);
  return websiteDb().$executeRaw`
    UPDATE "Member" SET "notifyLevel" = ${level}, "notifyLevelObservedAt" = ${level ? observedAt : null}
    WHERE "centralIssuer" = ${issuer} AND "centralSubject" = ${subject}
      AND ("notifyLevel" IS DISTINCT FROM ${level}
        OR ("notifyLevel" IS NOT NULL AND ("notifyLevelObservedAt" IS NULL
          OR "notifyLevelObservedAt" < ${stale})))
  `;
}
