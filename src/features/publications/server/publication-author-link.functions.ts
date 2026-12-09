import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { ContentStatus } from "@/generated/prisma/enums.js";
import {
  authorClaimSchema,
  authorLinkSchema,
} from "@/features/publications/lib/publication-admin-schema";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import {
  auditActor,
  canEditPublication,
  ownItemsOnly,
  requireSessionMember,
  type Actor,
  type Identity,
} from "@/features/auth/server/permissions.server";
import {
  memberAuthorIds,
  notifyCollaborators,
} from "@/features/content/server/collaboration-notify.server";
import { authorClaimTopic } from "@/features/content/server/collaboration-topics";
import { siteEditorIds } from "@/features/notifications/server/admin-recipients.server";
import { notify } from "@/features/notifications/server/notify.server";
import type { Prisma } from "@/generated/prisma/client.js";
import { PublicationError } from "./publication-admin.functions";

type Tx = Prisma.TransactionClient;

/**
 * Every refusal of a claim answers this one code: an unknown output or entry, a stale version,
 * an entry already taken, someone else's request. A member therefore cannot tell which outputs,
 * entries or versions exist.
 */
const refused = () => new PublicationError("INVALID");

const subjectOf = (id: string) => ({ type: "publication" as const, id });

/**
 * Who should review a new claim: the site's editors and administrators, and the output's
 * linked authors. The claimant is never among them.
 */
async function claimApprovers(tx: Tx, publicationId: string, claimantId: string) {
  const ids = new Set([
    ...(await siteEditorIds(tx)),
    ...(await memberAuthorIds(tx, subjectOf(publicationId))),
  ]);
  ids.delete(claimantId);
  return [...ids];
}

/**
 * Links one existing author entry of an output to a website member, or unlinks it. This is
 * the only change a published output accepts without being taken down: names, order and
 * every other field are not input here and stay as they are. Editors link and unlink any
 * entry directly. A member saying "this one is me" makes a claim instead (see
 * `requestAuthorClaim`); nothing is linked and no edit right is granted until it is approved.
 */
export const linkPublicationAuthor = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const owner = requireSessionMember(identity, (code) => new PublicationError(code));
    const parsed = authorLinkSchema.safeParse(input);
    if (!parsed.success) throw new PublicationError("INVALID");
    const change = parsed.data;
    const editor = !ownItemsOnly(owner);
    // Members may only claim an entry for themselves; anything else is an editorial decision.
    if (!editor) {
      if (change.action !== "link" || change.memberId !== owner.actorMemberId)
        throw new PublicationError("FORBIDDEN");
      return requestAuthorClaim(owner, change);
    }
    const actor = auditActor(owner);
    return websiteDb().$transaction(async (tx) => {
      const publication = await tx.publication.findUnique({
        where: { id: change.id },
        select: { title: true, version: true },
      });
      if (!publication) throw new PublicationError("NOT_FOUND");
      if (publication.version !== change.version) throw new PublicationError("CONFLICT");
      const entry = await tx.publicationAuthor.findUnique({
        where: { publicationId_position: { publicationId: change.id, position: change.position } },
        select: {
          id: true,
          memberId: true,
          externalName: true,
          member: { select: { displayName: true } },
        },
      });
      if (!entry) throw new PublicationError("INVALID");
      const subject = subjectOf(change.id);
      const before = await memberAuthorIds(tx, subject);

      if (change.action === "link") {
        // Only an unlinked entry is linked; changing who an entry is takes an unlink first.
        if (entry.memberId) throw new PublicationError("CONFLICT");
        const member = await tx.member.findUnique({
          where: { id: change.memberId },
          select: { id: true },
        });
        if (!member) throw new PublicationError("INVALID");
        // One person appears once in a byline.
        if (before.includes(member.id)) throw new PublicationError("INVALID");
      } else {
        if (!entry.memberId) throw new PublicationError("CONFLICT");
      }
      const bumped = await tx.publication.updateMany({
        where: { id: change.id, version: change.version },
        data: { version: { increment: 1 } },
      });
      if (bumped.count !== 1) throw new PublicationError("CONFLICT");
      const version = change.version + 1;
      await tx.publicationAuthor.update({
        where: { id: entry.id },
        // An unlinked entry keeps the name it showed, so the byline reads the same.
        data:
          change.action === "link"
            ? { memberId: change.memberId, externalName: null }
            : { memberId: null, externalName: entry.member?.displayName ?? "" },
      });
      // Claims on this entry were about the previous state of it.
      await tx.publicationAuthorClaim.deleteMany({
        where: { publicationId: change.id, position: change.position },
      });
      await tx.contentAudit.create({
        data: {
          ...actor,
          kind: "publication",
          contentId: change.id,
          action: change.action === "link" ? "link-author" : "unlink-author",
          version,
        },
      });
      const after = await memberAuthorIds(tx, subject);
      await notifyCollaborators(tx, {
        subject,
        data: { title: publication.title, kind: "publication" },
        actorId: actor.actorMemberId,
        change: "update",
        before,
        after,
        version,
      });
      return { id: change.id, version };
    });
  },
);

/**
 * A member asks to be linked to an unlinked entry of a published output. Creates a pending
 * claim, grants nothing, and notifies the approvers. A member already on the output (linked
 * to any entry) cannot claim another, as before.
 */
async function requestAuthorClaim(
  member: Actor,
  change: { id: string; version: number; position: number },
) {
  return websiteDb().$transaction(async (tx) => {
    const publication = await tx.publication.findUnique({
      where: { id: change.id },
      select: { title: true, version: true, status: true },
    });
    if (!publication || publication.status !== "PUBLISHED") throw refused();
    if (publication.version !== change.version) throw refused();
    const entry = await tx.publicationAuthor.findUnique({
      where: { publicationId_position: { publicationId: change.id, position: change.position } },
      select: { memberId: true, externalName: true },
    });
    if (!entry || entry.memberId || !entry.externalName) throw refused();
    const listed = await tx.publicationAuthor.count({
      where: { publicationId: change.id, memberId: member.actorMemberId },
    });
    if (listed) throw refused();
    const claim = await tx.publicationAuthorClaim
      .create({
        data: {
          publicationId: change.id,
          position: change.position,
          externalName: entry.externalName,
          memberId: member.actorMemberId,
        },
        select: { id: true },
      })
      .catch((error: unknown) => {
        // The same member asked for this entry already.
        if (error && typeof error === "object" && "code" in error && error.code === "P2002")
          throw refused();
        throw error;
      });
    await tx.contentAudit.create({
      data: {
        ...auditActor(member),
        kind: "publication",
        contentId: change.id,
        action: "claim-author",
        version: publication.version,
      },
    });
    await notify(tx, authorClaimTopic, {
      recipients: await claimApprovers(tx, change.id, member.actorMemberId),
      subject: subjectOf(change.id),
      actorId: member.actorMemberId,
      data: { title: publication.title, authorName: entry.externalName },
      dedupeKey: `publication:${change.id}:claim:${claim.id}`,
    });
    return { id: change.id, version: publication.version };
  });
}

/**
 * The claimant cancels their own pending request, or an approver accepts or declines it.
 * Accepting links the entry to the claimant (exactly like an editor's link) and bumps the
 * version; the approver may not accept their own claim, and the name must still match.
 */
export const changeAuthorClaim = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const owner = requireSessionMember(identity, (code) => new PublicationError(code));
  const parsed = authorClaimSchema.safeParse(input);
  if (!parsed.success) throw refused();
  const change = parsed.data;
  if (change.action === "request") return requestAuthorClaim(owner, change);
  const actor = auditActor(owner);
  return websiteDb().$transaction(async (tx) => {
    if (change.action === "cancel") {
      const publication = await tx.publication.findUnique({
        where: { id: change.id },
        select: { version: true },
      });
      if (!publication) throw refused();
      const removed = await tx.publicationAuthorClaim.deleteMany({
        where: {
          publicationId: change.id,
          position: change.position,
          memberId: owner.actorMemberId,
        },
      });
      if (removed.count !== 1) throw refused();
      await tx.contentAudit.create({
        data: {
          ...actor,
          kind: "publication",
          contentId: change.id,
          action: "cancel-claim",
          version: publication.version,
        },
      });
      return { id: change.id, version: publication.version };
    }

    // Approvers: editors, and anyone already linked to this output. Anyone else learns nothing.
    if (!(await canEditPublication(tx, owner, change.id))) throw refused();
    if (change.memberId === owner.actorMemberId) throw refused();
    const claim = await tx.publicationAuthorClaim.findUnique({
      where: {
        publicationId_position_memberId: {
          publicationId: change.id,
          position: change.position,
          memberId: change.memberId,
        },
      },
      select: { externalName: true },
    });
    if (!claim) throw refused();

    if (change.action === "decline") {
      const publication = await tx.publication.findUnique({
        where: { id: change.id },
        select: { version: true },
      });
      if (!publication) throw refused();
      await tx.publicationAuthorClaim.delete({
        where: {
          publicationId_position_memberId: {
            publicationId: change.id,
            position: change.position,
            memberId: change.memberId,
          },
        },
      });
      await tx.contentAudit.create({
        data: {
          ...actor,
          kind: "publication",
          contentId: change.id,
          action: "decline-claim",
          version: publication.version,
        },
      });
      return { id: change.id, version: publication.version };
    }

    // approve
    const publication = await tx.publication.findUnique({
      where: { id: change.id },
      select: { title: true, version: true, status: true },
    });
    if (!publication || publication.status !== "PUBLISHED") throw refused();
    if (publication.version !== change.version) throw refused();
    const entry = await tx.publicationAuthor.findUnique({
      where: { publicationId_position: { publicationId: change.id, position: change.position } },
      select: { id: true, memberId: true, externalName: true },
    });
    // The entry must still be the one that was claimed, and still unlinked.
    if (!entry || entry.memberId || entry.externalName !== claim.externalName) throw refused();
    const listed = await tx.publicationAuthor.count({
      where: { publicationId: change.id, memberId: change.memberId },
    });
    if (listed) throw refused();
    const subject = subjectOf(change.id);
    const before = await memberAuthorIds(tx, subject);
    const bumped = await tx.publication.updateMany({
      where: { id: change.id, version: change.version, status: "PUBLISHED" },
      data: { version: { increment: 1 } },
    });
    if (bumped.count !== 1) throw refused();
    const version = change.version + 1;
    await tx.publicationAuthor.update({
      where: { id: entry.id },
      data: { memberId: change.memberId, externalName: null },
    });
    await tx.publicationAuthorClaim.deleteMany({
      where: { publicationId: change.id, position: change.position },
    });
    await tx.contentAudit.create({
      data: {
        ...actor,
        kind: "publication",
        contentId: change.id,
        action: "approve-claim",
        version,
      },
    });
    const after = await memberAuthorIds(tx, subject);
    await notifyCollaborators(tx, {
      subject,
      data: { title: publication.title, kind: "publication" },
      actorId: actor.actorMemberId,
      change: "update",
      before,
      after,
      version,
    });
    return { id: change.id, version };
  });
});

export const changePublicationAuthorLink = createServerFn({ method: "POST" })
  .validator(authorLinkSchema)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      return {
        ok: true as const,
        item: await linkPublicationAuthor(await currentIdentity(), data),
      };
    } catch (error) {
      if (error instanceof PublicationError) return { ok: false as const, error: error.code };
      console.error("Website publication author link failed");
      return { ok: false as const, error: "UNAVAILABLE" as const };
    }
  });

export const changePublicationAuthorClaim = createServerFn({ method: "POST" })
  .validator(authorClaimSchema)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      return {
        ok: true as const,
        item: await changeAuthorClaim(await currentIdentity(), data),
      };
    } catch (error) {
      if (error instanceof PublicationError) return { ok: false as const, error: error.code };
      console.error("Website publication author claim failed");
      return { ok: false as const, error: "UNAVAILABLE" as const };
    }
  });

/**
 * The claim choices one signed-in member has on one published output: the unlinked byline
 * entries they may claim, and the ones they already asked about. Nothing is listed for
 * anonymous visitors, non-members, or someone already on the byline.
 */
export const authorClaimOptions = createServerOnlyFn(async (identity: Identity, id: string) => {
  const viewer = identity?.state === "authenticated" && identity.member ? identity.member.id : null;
  if (!viewer) return { state: "signed-out" as const };
  const row = await websiteDb().publication.findFirst({
    where: { id, status: ContentStatus.PUBLISHED },
    select: {
      version: true,
      authors: {
        orderBy: { position: "asc" },
        select: { position: true, memberId: true, externalName: true },
      },
      authorClaims: { where: { memberId: viewer }, select: { position: true } },
    },
  });
  if (!row) return { state: "not-found" as const };
  const requested = row.authorClaims.map((claim) => claim.position);
  const onByline = row.authors.some((author) => author.memberId === viewer);
  const claimable = onByline
    ? []
    : row.authors
        .filter(
          (author) =>
            !author.memberId && author.externalName && !requested.includes(author.position),
        )
        .map((author) => author.position);
  return { state: "ready" as const, version: row.version, claimable, requested };
});

export const getAuthorClaimOptions = createServerFn({ method: "GET" })
  .validator(
    z.object({
      id: z
        .string()
        .min(1)
        .max(128)
        .regex(/^[A-Za-z0-9_-]+$/),
    }),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      return await authorClaimOptions(await currentIdentity(), data.id);
    } catch {
      console.error("Website author claim options failed");
      return { state: "unavailable" as const };
    }
  });
