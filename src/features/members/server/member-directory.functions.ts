import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import {
  admin,
  failure,
  idSchema,
  MemberError,
  noStore,
  validated,
  type Identity,
} from "./member-guard.server";

/*
 * The public member directory's layout: featured people first, then admin-ordered groups,
 * each with its own member order. Saved as a whole with one revision, so two admins cannot
 * silently overwrite each other's arrangement. Profile edits keep their own `version`.
 */

const LAYOUT_ID = 1;

const layoutSchema = z.strictObject({
  revision: z.number().int().min(1),
  featured: z.array(idSchema).max(20),
  groups: z
    .array(
      z.strictObject({
        // null creates the group.
        id: idSchema.nullable(),
        name: z.string().trim().min(1).max(40),
        nameEn: z
          .string()
          .trim()
          .max(60)
          .nullable()
          .transform((value) => value || null),
        members: z.array(idSchema).max(500),
      }),
    )
    .max(30),
  ungrouped: z.array(idSchema).max(1000),
});
export type DirectoryLayoutInput = z.input<typeof layoutSchema>;

export const readMemberDirectory = createServerOnlyFn(async (identity: Identity) => {
  admin(identity);
  const db = websiteDb();
  const [layout, groups, members] = await Promise.all([
    db.memberDirectoryLayout.findUnique({ where: { id: LAYOUT_ID } }),
    db.memberGroup.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.member.findMany({
      orderBy: [{ groupPosition: "asc" }, { displayName: "asc" }],
      select: {
        id: true,
        displayName: true,
        title: true,
        avatarUpdatedAt: true,
        isListed: true,
        version: true,
        featured: true,
        featuredPosition: true,
        groupId: true,
      },
    }),
  ]);
  return {
    revision: layout?.revision ?? 1,
    featured: members
      .filter((member) => member.featured)
      .sort((a, b) => a.featuredPosition - b.featuredPosition)
      .map((member) => member.id),
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      nameEn: group.nameEn,
      members: members
        .filter((member) => !member.featured && member.groupId === group.id)
        .map((member) => member.id),
    })),
    ungrouped: members
      .filter((member) => !member.featured && !member.groupId)
      .map((member) => member.id),
    members: members.map((member) => ({
      id: member.id,
      displayName: member.displayName,
      title: member.title,
      avatarUpdatedAt: member.avatarUpdatedAt?.toISOString() ?? null,
      isListed: member.isListed,
      version: member.version,
    })),
  };
});

export const applyMemberDirectory = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = admin(identity);
    const layout = validated(layoutSchema, input);
    const placed = [
      ...layout.featured,
      ...layout.groups.flatMap((group) => group.members),
      ...layout.ungrouped,
    ];
    if (new Set(placed).size !== placed.length) throw new MemberError("INVALID");
    const groupIds = layout.groups.flatMap((group) => (group.id ? [group.id] : []));
    if (new Set(groupIds).size !== groupIds.length) throw new MemberError("INVALID");
    try {
      return await websiteDb().$transaction(
        async (tx) => {
          // Lock the layout row so concurrent saves queue up and the revision check holds.
          await tx.memberDirectoryLayout.upsert({
            where: { id: LAYOUT_ID },
            create: { id: LAYOUT_ID },
            update: {},
          });
          const [current] = await tx.$queryRaw<{ revision: number }[]>`
          SELECT "revision" FROM "MemberDirectoryLayout" WHERE "id" = ${LAYOUT_ID} FOR UPDATE`;
          if (current?.revision !== layout.revision) throw new MemberError("CONFLICT");
          if ((await tx.member.count({ where: { id: { in: placed } } })) !== placed.length)
            throw new MemberError("INVALID");
          const existing = await tx.memberGroup.findMany({ select: { id: true } });
          if (groupIds.some((id) => !existing.some((group) => group.id === id)))
            throw new MemberError("CONFLICT");

          // Groups: keep, rename and reorder the listed ones, create new ones, drop the rest.
          const ids: string[] = [];
          for (const [position, group] of layout.groups.entries()) {
            const data = { name: group.name, nameEn: group.nameEn, position };
            const row = group.id
              ? await tx.memberGroup.update({ where: { id: group.id }, data })
              : await tx.memberGroup.create({ data });
            ids.push(row.id);
          }
          await tx.memberGroup.deleteMany({ where: { id: { notIn: ids } } });

          // Placements; members not mentioned (added meanwhile) keep theirs.
          for (const [position, id] of layout.featured.entries())
            await tx.member.update({
              where: { id },
              data: { featured: true, featuredPosition: position, groupId: null, groupPosition: 0 },
            });
          for (const [index, group] of layout.groups.entries())
            for (const [position, id] of group.members.entries())
              await tx.member.update({
                where: { id },
                data: { featured: false, groupId: ids[index]!, groupPosition: position },
              });
          for (const [position, id] of layout.ungrouped.entries())
            await tx.member.update({
              where: { id },
              data: { featured: false, groupId: null, groupPosition: position },
            });

          const saved = await tx.memberDirectoryLayout.update({
            where: { id: LAYOUT_ID },
            data: { revision: { increment: 1 } },
          });
          await tx.contentAudit.create({
            data: {
              ...actor,
              kind: "member",
              contentId: "directory",
              action: "layout",
              version: saved.revision,
            },
          });
          return { revision: saved.revision, groupIds: ids };
        },
        { timeout: 15_000, maxWait: 10_000 },
      );
    } catch (error) {
      throw new MemberError(failure(error));
    }
  },
);

export const getMemberDirectory = createServerFn({ method: "GET" }).handler(async () => {
  noStore();
  try {
    return {
      state: "ready" as const,
      ...(await readMemberDirectory(await currentIdentity())),
    };
  } catch (error) {
    return { state: failure(error) };
  }
});

export const saveMemberDirectory = createServerFn({ method: "POST" })
  // Validated inside applyMemberDirectory, so a bad layout returns INVALID instead of a 500.
  .validator((data: DirectoryLayoutInput) => data)
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        ok: true as const,
        ...(await applyMemberDirectory(await currentIdentity(), data)),
      };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });
