import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { isWriteConflict } from "@/server/write-conflict.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import type { Prisma } from "@/generated/prisma/client.js";
import {
  admin,
  failure,
  idSchema,
  MemberError,
  noStore,
  validated,
  type Identity,
} from "./member-guard.server";

const target = z.strictObject({ id: idSchema });
const change = z.strictObject({
  id: idSchema,
  version: z.number().int().min(1).max(2_147_483_646),
  action: z.enum(["hide", "delete"]),
});

async function impact(tx: Prisma.TransactionClient, id: string) {
  const member = await tx.member.findUnique({
    where: { id },
    include: {
      bookingSettings: { select: { memberId: true } },
      notificationPreference: { select: { memberId: true } },
      calendarFeed: { select: { memberId: true } },
      _count: {
        select: {
          authorships: true,
          postAuthorships: true,
          availabilityRules: true,
          availabilityExceptions: true,
          requestedBookings: true,
          participations: true,
          invitationsSent: true,
          events: true,
          notifications: true,
          pushSubscriptions: true,
        },
      },
    },
  });
  if (!member) throw new MemberError("CONFLICT");
  const [outboxActor, auditActor, accountHistory, auditHistory, assetHistory] = await Promise.all([
    tx.notificationOutbox.count({ where: { actorId: id } }),
    tx.contentAudit.count({ where: { actorMemberId: id } }),
    tx.contentAudit.count({
      where: {
        kind: "member",
        contentId: id,
        action: { in: ["link", "unlink", "operator-create", "auto-create", "merge-account"] },
      },
    }),
    tx.contentAudit.count({ where: { kind: "member", contentId: id } }),
    tx.contentAudit.count({
      where: {
        kind: "member",
        contentId: id,
        action: {
          in: [
            "avatar-set",
            "avatar-remove",
            "portrait-set",
            "portrait-remove",
            "photo-avatar",
            "photo-portrait",
            "photo-avatar-remove",
            "photo-portrait-remove",
          ],
        },
      },
    }),
  ]);
  const counts = {
    ...member._count,
    bookingSettings: member.bookingSettings ? 1 : 0,
    notificationPreference: member.notificationPreference ? 1 : 0,
    calendarFeed: member.calendarFeed ? 1 : 0,
    outboxActor,
    auditActor,
    accountHistory,
    avatar: member.avatarUpdatedAt ? 1 : 0,
    portrait: member.portraitUpdatedAt ? 1 : 0,
    centralIdentity: member.centralIssuer || member.centralSubject ? 1 : 0,
  };
  return {
    title: member.displayName,
    version: member.version,
    counts: { ...counts, group: member.groupId ? 1 : 0, assetHistory, auditHistory },
    canDelete: Object.values(counts).every((count) => count === 0),
  };
}

export const readMemberDeletion = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  admin(identity);
  const { id } = validated(target, input);
  return websiteDb().$transaction((tx) => impact(tx, id), { isolationLevel: "RepeatableRead" });
});

export const applyMemberDeletion = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = admin(identity);
    const data = validated(change, input);
    try {
      return await websiteDb().$transaction(
        async (tx) => {
          // Block FK writers and profile/account/photo changes while checking every relation.
          await tx.$queryRaw`SELECT id FROM "Member" WHERE id = ${data.id} FOR UPDATE`;
          const preview = await impact(tx, data.id);
          if (preview.version !== data.version || (data.action === "delete" && !preview.canDelete))
            throw new MemberError("CONFLICT");
          const where = { id: data.id, version: data.version };
          const result =
            data.action === "hide"
              ? await tx.member.updateMany({
                  where,
                  data: { isListed: false, version: { increment: 1 } },
                })
              : await tx.member.deleteMany({ where });
          if (result.count !== 1) throw new MemberError("CONFLICT");
          await tx.contentAudit.create({
            data: {
              ...actor,
              kind: "member",
              contentId: data.id,
              action: data.action === "hide" ? "unlist" : "delete",
              version: data.version + 1,
            },
          });
          return { id: data.id };
        },
        { isolationLevel: "Serializable" },
      );
    } catch (error) {
      if (isWriteConflict(error)) throw new MemberError("CONFLICT");
      throw error;
    }
  },
);

export const getMemberDeletion = createServerFn({ method: "GET" })
  .validator(target)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, impact: await readMemberDeletion(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });

export const changeMemberDeletion = createServerFn({ method: "POST" })
  .validator(change)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, item: await applyMemberDeletion(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });
