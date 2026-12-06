import type { z } from "zod";
import type { Prisma } from "@/generated/prisma/client.js";
import { Locale } from "@/generated/prisma/enums.js";
import { contentEditSchema, type kindSchema } from "@/features/content/lib/content-admin-schema";
import {
  releaseImageUses,
  syncImageUses,
  type ImageSubject,
} from "@/features/rich-text/server/content-images.server";

/**
 * Draft revisions of published posts and custom pages (ContentRevision). The public page
 * reads only the item's own row; a revision holds every editable field as edited until
 * 發布更新 copies it onto the row or 捨棄變更 drops it. Its body's images are tracked under
 * `<kind>-revision`, so they stay private like a draft's until the update is published.
 */

type Tx = Prisma.TransactionClient;
type Kind = z.infer<typeof kindSchema>;
export type EditFields = z.infer<typeof contentEditSchema>;

const itemWhere = (kind: Kind, id: string) => (kind === "page" ? { pageId: id } : { postId: id });
export const revisionImageSubject = (kind: Kind, id: string): ImageSubject => ({
  kind: `${kind}-revision`,
  id,
});
const localeName = (value: Locale): "zh" | "en" => (value === Locale.EN ? "en" : "zh");

/** Tags without case-insensitive repeats, in their given order. */
export function uniqueTags(tags: string[]) {
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function readRevision(db: Tx, kind: Kind, id: string) {
  const row = await db.contentRevision.findUnique({
    where: itemWhere(kind, id),
    select: { fields: true, editorMemberId: true, updatedAt: true },
  });
  if (!row) return null;
  // Written only by saveRevision, but read back through the same contract.
  const parsed = contentEditSchema.safeParse(row.fields);
  if (!parsed.success) throw new Error("Stored content revision is invalid");
  return { fields: parsed.data, editorMemberId: row.editorMemberId, updatedAt: row.updatedAt };
}

/** Which of `ids` have a draft revision. */
export async function revisedIds(db: Tx, kind: Kind, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await db.contentRevision.findMany({
    where: kind === "page" ? { pageId: { in: ids } } : { postId: { in: ids } },
    select: { postId: true, pageId: true },
  });
  return new Set(rows.flatMap((row) => [row.postId ?? row.pageId ?? ""]));
}

/** Creates or replaces the item's revision with `fields` (already sanitised). */
export async function saveRevision(
  tx: Tx,
  kind: Kind,
  id: string,
  fields: EditFields,
  editorMemberId: string,
) {
  const data = { fields, editorMemberId };
  await tx.contentRevision.upsert({
    where: itemWhere(kind, id),
    create: { ...itemWhere(kind, id), ...data },
    update: data,
  });
  await syncImageUses(
    tx,
    revisionImageSubject(kind, id),
    fields.bodyFormat === "RICH_HTML" ? [fields.body] : [],
  );
}

/** Drops the item's revision, if any, and the image uses of its body. */
export async function dropRevision(tx: Tx, kind: Kind, id: string) {
  await tx.contentRevision.deleteMany({ where: itemWhere(kind, id) });
  await releaseImageUses(tx, revisionImageSubject(kind, id));
}

/**
 * A translation group was renamed: siblings' revisions that kept the old address follow it
 * (a revision with its own pending address keeps that).
 */
export async function followRename(tx: Tx, postIds: string[], from: string, to: string) {
  if (!postIds.length) return;
  const rows = await tx.contentRevision.findMany({
    where: { postId: { in: postIds } },
    select: { id: true, fields: true },
  });
  for (const row of rows) {
    const parsed = contentEditSchema.safeParse(row.fields);
    if (parsed.success && parsed.data.slug === from)
      await tx.contentRevision.update({
        where: { id: row.id },
        data: { fields: { ...parsed.data, slug: to } },
      });
  }
}

/**
 * Moves a published item's version on without touching `updatedAt`, which public pages and
 * the sitemap show: saving or dropping a revision is not a public change.
 */
export async function bumpPublishedVersion(tx: Tx, kind: Kind, id: string, version: number) {
  const count =
    kind === "page"
      ? await tx.$executeRaw`UPDATE "CustomPage" SET "version" = "version" + 1
          WHERE "id" = ${id} AND "version" = ${version} AND "status" = 'PUBLISHED'`
      : await tx.$executeRaw`UPDATE "Post" SET "version" = "version" + 1
          WHERE "id" = ${id} AND "version" = ${version} AND "status" = 'PUBLISHED'
            AND "kind" = ${kind === "news" ? "NEWS" : "BLOG"}::"PostKind"`;
  return count === 1;
}

/** Every editable field of the item as stored in its own (public, when published) row. */
export async function storedFields(tx: Tx, kind: Kind, id: string): Promise<EditFields> {
  if (kind === "page") {
    const page = await tx.customPage.findUniqueOrThrow({
      where: { id },
      select: {
        slug: true,
        title: true,
        body: true,
        bodyFormat: true,
        visibility: true,
        navigationLabel: true,
        menuPlacement: true,
        menuPosition: true,
      },
    });
    return page;
  }
  const post = await tx.post.findUniqueOrThrow({
    where: { id },
    select: {
      slug: true,
      title: true,
      body: true,
      bodyFormat: true,
      locale: true,
      summary: true,
      categoryId: true,
      seriesId: true,
      seriesPosition: true,
      authors: { orderBy: { position: "asc" }, select: { memberId: true, externalName: true } },
      tags: { orderBy: { tag: "asc" }, select: { tag: true } },
      publications: { select: { publicationId: true } },
    },
  });
  return {
    ...post,
    locale: localeName(post.locale),
    tags: post.tags.map((entry) => entry.tag),
    publicationIds: post.publications.map((entry) => entry.publicationId),
  };
}

/**
 * `base` with the fields `edit` carries; absent optional fields keep their value, as an
 * update of a draft does. The result holds exactly the fields of the item's kind.
 */
export function mergeEdit(kind: Kind, base: EditFields, edit: EditFields): EditFields {
  const pick = <K extends keyof EditFields>(key: K) =>
    edit[key] === undefined ? base[key] : edit[key];
  const common = {
    slug: edit.slug,
    title: edit.title,
    body: edit.body,
    bodyFormat: edit.bodyFormat,
  };
  if (kind === "page")
    return {
      ...common,
      visibility: pick("visibility") ?? "PUBLIC",
      navigationLabel: pick("navigationLabel") || null,
      menuPlacement: pick("menuPlacement") ?? "NONE",
      menuPosition: pick("menuPosition") ?? 0,
    };
  const seriesId = pick("seriesId") ?? null;
  return {
    ...common,
    locale: pick("locale") ?? "zh",
    summary: pick("summary") || null,
    categoryId: pick("categoryId") ?? null,
    seriesId,
    seriesPosition: seriesId ? (pick("seriesPosition") ?? null) : null,
    tags: uniqueTags(pick("tags") ?? []),
    authors: pick("authors") ?? [],
    publicationIds: [...new Set(pick("publicationIds") ?? [])],
  };
}

/**
 * The fields with references to deleted categories, series, outputs or members dropped, as
 * deleting those does to stored posts. `dropped` tells whether anything was removed.
 */
export async function liveReferences(tx: Tx, fields: EditFields) {
  const memberIds = (fields.authors ?? []).flatMap((author) =>
    author.memberId ? [author.memberId] : [],
  );
  const [category, series, publications, members] = await Promise.all([
    fields.categoryId
      ? tx.postCategory.count({ where: { id: fields.categoryId } })
      : Promise.resolve(1),
    fields.seriesId ? tx.postSeries.count({ where: { id: fields.seriesId } }) : Promise.resolve(1),
    fields.publicationIds?.length
      ? tx.publication.findMany({
          where: { id: { in: fields.publicationIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
    memberIds.length
      ? tx.member.findMany({ where: { id: { in: memberIds } }, select: { id: true } })
      : Promise.resolve([]),
  ]);
  const knownPublications = new Set(publications.map((row) => row.id));
  const knownMembers = new Set(members.map((row) => row.id));
  const live: EditFields = {
    ...fields,
    ...(fields.categoryId === undefined ? {} : { categoryId: category ? fields.categoryId : null }),
    ...(fields.seriesId === undefined
      ? {}
      : {
          seriesId: series ? fields.seriesId : null,
          seriesPosition: series ? fields.seriesPosition : null,
        }),
    ...(fields.publicationIds === undefined
      ? {}
      : { publicationIds: fields.publicationIds.filter((id) => knownPublications.has(id)) }),
    ...(fields.authors === undefined
      ? {}
      : {
          authors: fields.authors.filter(
            (author) => !author.memberId || knownMembers.has(author.memberId),
          ),
        }),
  };
  return { fields: live, dropped: JSON.stringify(live) !== JSON.stringify(fields) };
}
