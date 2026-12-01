import type { Prisma } from "@/generated/prisma/client.js";
import type { currentIdentity } from "./identity.server";
import { hasLevel, websiteLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";

/**
 * Website capabilities (server only). Members work on blog posts and research outputs they
 * author and read analytics; editors manage all content; administrators also manage members,
 * the activity log and system settings. Every server function checks here, whatever the UI shows.
 */

export type Identity = Awaited<ReturnType<typeof currentIdentity>>;
export type Actor = {
  level: WebsiteLevel;
  actorIssuer: string;
  actorSubject: string;
  actorMemberId: string;
};
type Refusal = "UNAVAILABLE" | "FORBIDDEN";
/**
 * For editors that can sign in again in place: an ended session (SIGNED_OUT) is told apart
 * from a signed-in account that lacks the level or a linked profile (FORBIDDEN).
 */
export type SessionRefusal = Refusal | "SIGNED_OUT";

/** The caller's level when signed in with a linked profile, otherwise null. */
export function identityLevel(identity: Identity): WebsiteLevel | null {
  if (identity?.state !== "authenticated" || !identity.member) return null;
  return websiteLevel(identity.roles);
}

/** Like `requireLevel`, but an ended session refuses with SIGNED_OUT. */
export function requireSessionLevel(
  identity: Identity,
  minimum: WebsiteLevel,
  refuse: (code: SessionRefusal) => Error,
): Actor {
  if (identity?.state === "unavailable") throw refuse("UNAVAILABLE");
  if (identity?.state !== "authenticated") throw refuse("SIGNED_OUT");
  const level = identityLevel(identity);
  if (!identity.member || !hasLevel(level, minimum)) throw refuse("FORBIDDEN");
  return {
    level: level as WebsiteLevel,
    actorIssuer: identity.issuer,
    actorSubject: identity.subject,
    actorMemberId: identity.member.id,
  };
}

/** The audit actor at `minimum` or above; `refuse` builds the caller module's own error. */
export const requireLevel = (
  identity: Identity,
  minimum: WebsiteLevel,
  refuse: (code: Refusal) => Error,
): Actor =>
  requireSessionLevel(identity, minimum, (code) =>
    refuse(code === "SIGNED_OUT" ? "FORBIDDEN" : code),
  );

export const requireMember = (identity: Identity, refuse: (code: Refusal) => Error) =>
  requireLevel(identity, "member", refuse);
export const requireEditor = (identity: Identity, refuse: (code: Refusal) => Error) =>
  requireLevel(identity, "editor", refuse);
export const requireAdmin = (identity: Identity, refuse: (code: Refusal) => Error) =>
  requireLevel(identity, "admin", refuse);
export const requireSessionMember = (identity: Identity, refuse: (code: SessionRefusal) => Error) =>
  requireSessionLevel(identity, "member", refuse);

/** Audit columns only, for writes that must not carry the level. */
export function auditActor({ actorIssuer, actorSubject, actorMemberId }: Actor) {
  return { actorIssuer, actorSubject, actorMemberId };
}

/** True when the actor's work is limited to items they author. */
export const ownItemsOnly = (actor: Actor) => !hasLevel(actor.level, "editor");

/** Prisma filter for posts or publications that list this member as an author. */
export const authoredBy = (memberId: string) => ({ authors: { some: { memberId } } });

type AuthorTables = Pick<Prisma.TransactionClient, "postAuthor" | "publicationAuthor">;

/**
 * Editors edit any post. A member edits a blog post only while the stored authors (never the
 * submitted ones) include them; news stays with editors even when a member is named on it.
 */
export async function canEditPost(db: AuthorTables, actor: Actor, postId: string) {
  if (!ownItemsOnly(actor)) return true;
  const count = await db.postAuthor.count({
    where: { postId, memberId: actor.actorMemberId, post: { kind: "BLOG" } },
  });
  return count > 0;
}

/**
 * A translation group shares one slug. Adding a post to an existing group needs edit rights on
 * at least one post already in it (an author adding a translation of their own post); an empty
 * group is free. Renaming a group moves every sibling's address, so it needs edit rights on all.
 */
export async function canEditAnyPost(db: AuthorTables, actor: Actor, postIds: readonly string[]) {
  if (!postIds.length || !ownItemsOnly(actor)) return true;
  for (const postId of postIds) if (await canEditPost(db, actor, postId)) return true;
  return false;
}

export async function canEditEveryPost(db: AuthorTables, actor: Actor, postIds: readonly string[]) {
  for (const postId of postIds) if (!(await canEditPost(db, actor, postId))) return false;
  return true;
}

/** Editors edit any output; a member only those whose stored authors include them. */
export async function canEditPublication(db: AuthorTables, actor: Actor, publicationId: string) {
  if (!ownItemsOnly(actor)) return true;
  const count = await db.publicationAuthor.count({
    where: { publicationId, memberId: actor.actorMemberId },
  });
  return count > 0;
}

/** A member's save must keep them among the authors, or they would lose access to it. */
export function keepsSelfAsAuthor(actor: Actor, authors: readonly { memberId: string | null }[]) {
  return !ownItemsOnly(actor) || authors.some((author) => author.memberId === actor.actorMemberId);
}

/** New items from a member always name them; they are added last when left out. */
export function withSelfAsAuthor<
  T extends { memberId: string | null; externalName: string | null },
>(actor: Actor, authors: readonly T[]): (T | { memberId: string; externalName: null })[] {
  if (keepsSelfAsAuthor(actor, authors)) return [...authors];
  return [...authors, { memberId: actor.actorMemberId, externalName: null }];
}
