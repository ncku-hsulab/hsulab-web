/**
 * Whether a member profile still stands for a live central account, for the channels that
 * reach a person without a session: email and push delivery, the ICS feed and push action
 * tokens. Bound to a central account, and not reported gone by Portal (`identityRevokedAt`).
 * Not signing in for a while never makes a profile inactive.
 */
export type IdentityStatus = {
  centralIssuer: string | null;
  centralSubject: string | null;
  identityRevokedAt: Date | null;
};

export const identityStatusSelect = {
  centralIssuer: true,
  centralSubject: true,
  identityRevokedAt: true,
} as const;

/** Prisma filter for profiles whose sessionless channels may run. */
export const activeIdentityWhere = {
  centralIssuer: { not: null },
  centralSubject: { not: null },
  identityRevokedAt: null,
} as const;

export function isActiveIdentity(member: IdentityStatus | null | undefined): boolean {
  return Boolean(
    member?.centralIssuer && member.centralSubject && member.identityRevokedAt === null,
  );
}
