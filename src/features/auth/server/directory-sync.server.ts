import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { markIdentityRevoked } from "./identity-status.server";

/**
 * Portal's member directory (`/api/v1/member-directory`), read with a website administrator's
 * access token. It lists only ACTIVE and PENDING accounts, so a subject lookup that comes back
 * empty is Portal's word that the account is disabled or deleted. It carries no roles and no
 * verification flag, so it cannot report a removed website role; UserInfo covers that.
 */

const directorySchema = z.object({
  items: z
    .array(
      z.object({
        subject: z.uuid(),
        displayName: z.string(),
        username: z.string(),
        email: z.email(),
      }),
    )
    .max(20),
});
export type DirectoryAccount = z.infer<typeof directorySchema>["items"][number];
export type DirectoryFilter = { query: string } | { subject: string };

export async function fetchDirectory(
  issuer: URL,
  accessToken: string,
  filter: DirectoryFilter,
): Promise<DirectoryAccount[]> {
  const url = new URL("/api/v1/member-directory", issuer);
  for (const [key, value] of Object.entries(filter)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Directory unavailable");
  return directorySchema.parse(await response.json()).items;
}

/** What one directory answer means for a bound profile. */
export function directoryVerdict(
  member: { centralSubject: string; notificationEmail: string | null },
  items: readonly DirectoryAccount[],
): { revoked: true } | { revoked: false; email: string | null } {
  const account = items.find((item) => item.subject === member.centralSubject);
  if (!account) return { revoked: true };
  // Only a profile that already had a verified address follows an address change: a pending
  // account's address is unverified, and only verified sign-ins start email delivery. Portal
  // applies an address change only after the new address is confirmed.
  const changed =
    member.notificationEmail !== null &&
    account.email.toLowerCase() !== member.notificationEmail.toLowerCase();
  return { revoked: false, email: changed ? account.email : null };
}

/** How often an administrator's activity re-checks every bound profile against Portal. */
export const directorySyncEveryMs = 6 * 3_600_000;
const sync = { nextAt: 0, running: false };

/**
 * Checks every profile bound to `issuer` against the directory: marks accounts Portal no
 * longer lists and follows confirmed address changes, so neither waits for that person's
 * next sign-in. Any failed lookup stops the pass and changes nothing further; a failure is
 * never read as a revocation.
 */
export async function syncCentralAccounts(issuer: URL, accessToken: string, now = new Date()) {
  const db = websiteDb();
  const members = await db.member.findMany({
    where: { centralIssuer: issuer.origin, centralSubject: { not: null }, identityRevokedAt: null },
    select: { id: true, centralSubject: true, notificationEmail: true },
    orderBy: { id: "asc" },
    take: 1000,
  });
  const counts = { checked: 0, revoked: 0, emails: 0 };
  for (const member of members) {
    if (!member.centralSubject || !z.uuid().safeParse(member.centralSubject).success) continue;
    const bound = {
      centralSubject: member.centralSubject,
      notificationEmail: member.notificationEmail,
    };
    const verdict = directoryVerdict(
      bound,
      await fetchDirectory(issuer, accessToken, { subject: member.centralSubject }),
    );
    counts.checked++;
    if (verdict.revoked) {
      counts.revoked += await markIdentityRevoked(issuer.origin, member.centralSubject, now);
    } else if (verdict.email) {
      // Same guard as the sign-in snapshot: a newer verified observation is never overwritten.
      counts.emails += await db.$executeRaw`
        UPDATE "Member" SET "notificationEmail" = ${verdict.email},
          "notificationEmailObservedAt" = ${now}
        WHERE id = ${member.id} AND "centralSubject" = ${member.centralSubject}
          AND "notificationEmail" IS NOT NULL
          AND ("notificationEmailObservedAt" IS NULL OR "notificationEmailObservedAt" < ${now})
      `;
    }
  }
  return counts;
}

/**
 * Starts a background pass when one is due. Called with a verified administrator's token;
 * never blocks or fails that administrator's request.
 */
export function scheduleCentralAccountSync(issuer: URL, accessToken: string, now = Date.now()) {
  if (sync.running || now < sync.nextAt) return false;
  sync.running = true;
  sync.nextAt = now + directorySyncEveryMs;
  void syncCentralAccounts(issuer, accessToken)
    .then((counts) => {
      if (counts.revoked || counts.emails)
        console.log(JSON.stringify({ event: "identity.directory_sync", ...counts }));
    })
    .catch(() => {
      // Retry sooner than a full interval; no tokens, subjects or addresses in logs.
      sync.nextAt = Date.now() + 15 * 60_000;
      console.error(JSON.stringify({ event: "identity.directory_sync.error" }));
    })
    .finally(() => {
      sync.running = false;
    });
  return true;
}
