import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import {
  auditActor,
  ownItemsOnly,
  requireMember,
  type Identity,
} from "@/features/auth/server/permissions.server";
import {
  memberAuthorIds,
  notifyCollaborators,
} from "@/features/content/server/collaboration-notify.server";
import { PublicationError } from "./publication-admin.functions";

/**
 * Links one existing author entry of an output to a website member, or unlinks it. This is
 * the only change a published output accepts without being taken down: names, order and
 * every other field are not input here and stay as they are. Editors link and unlink any
 * entry; a member may only link an unlinked entry to themself (and may not unlink themself,
 * which would take their own edit access away).
 */
const id = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
const target = {
  id,
  version: z.number().int().min(1).max(2_147_483_646),
  /** The entry's place in the byline (1-based), as the editor lists it. */
  position: z.number().int().min(1).max(100),
};
const linkSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("link"), ...target, memberId: id }),
  z.strictObject({ action: z.literal("unlink"), ...target }),
]);

export const linkPublicationAuthor = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const owner = requireMember(identity, (code) => new PublicationError(code));
    const parsed = linkSchema.safeParse(input);
    if (!parsed.success) throw new PublicationError("INVALID");
    const change = parsed.data;
    const editor = !ownItemsOnly(owner);
    // Members only ever link themselves; anything else is an editorial decision.
    if (!editor && (change.action !== "link" || change.memberId !== owner.actorMemberId))
      throw new PublicationError("FORBIDDEN");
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
      const subject = { type: "publication" as const, id: change.id };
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

export const changePublicationAuthorLink = createServerFn({ method: "POST" })
  .validator(linkSchema)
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
