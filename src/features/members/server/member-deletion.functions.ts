import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { isWriteConflict } from "@/server/write-conflict.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { memberCascade, purgeMember, removePhotos } from "./member-purge.server";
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

export const readMemberDeletion = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const { actorMemberId } = admin(identity);
  const { id } = validated(target, input);
  const cascade = await websiteDb().$transaction((tx) => memberCascade(tx, id), {
    isolationLevel: "RepeatableRead",
  });
  if (!cascade) throw new MemberError("CONFLICT");
  return { ...cascade, self: cascade.member.id === actorMemberId };
});

export const applyMemberDeletion = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = admin(identity);
    const data = validated(change, input);
    try {
      const photos = await websiteDb().$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Member" WHERE id = ${data.id} FOR UPDATE`;
          const cascade = await memberCascade(tx, data.id);
          if (!cascade || cascade.member.version !== data.version)
            throw new MemberError("CONFLICT");
          if (data.action === "hide") {
            const hidden = await tx.member.updateMany({
              where: { id: data.id, version: data.version },
              data: { isListed: false, version: { increment: 1 } },
            });
            if (hidden.count !== 1) throw new MemberError("CONFLICT");
          } else if (!(await purgeMember(tx, cascade.member))) throw new MemberError("CONFLICT");
          await tx.contentAudit.create({
            data: {
              ...actor,
              kind: "member",
              contentId: data.id,
              action: data.action === "hide" ? "unlist" : "delete",
              version: data.version + 1,
            },
          });
          return data.action === "delete" ? cascade.photos : [];
        },
        { isolationLevel: "Serializable" },
      );
      await removePhotos(data.id, photos);
      return { id: data.id };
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
