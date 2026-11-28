import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { taxonomyChangeSchema } from "@/features/content/lib/post-taxonomy-schema";
import { websiteDb } from "@/server/db.server";
import { isWriteConflict } from "@/server/write-conflict.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import {
  auditActor,
  requireEditor,
  requireMember,
} from "@/features/auth/server/permissions.server";

type Identity = Awaited<ReturnType<typeof currentIdentity>>;
type Code = "FORBIDDEN" | "INVALID" | "DUPLICATE_SLUG" | "CONFLICT" | "UNAVAILABLE";

export class TaxonomyError extends Error {
  constructor(public readonly code: Code) {
    super(code);
  }
}

const changeSchema = taxonomyChangeSchema;

const refuse = (code: "UNAVAILABLE" | "FORBIDDEN") => new TaxonomyError(code);

/** The workspace error code for any failure of a taxonomy operation (logs unexpected ones). */
export const taxonomyFailure = createServerOnlyFn((error: unknown): Code => {
  if (error instanceof TaxonomyError) return error.code;
  if (error && typeof error === "object" && "code" in error && error.code === "P2002")
    return "DUPLICATE_SLUG";
  console.error("Website post taxonomy operation failed");
  return "UNAVAILABLE";
});

/** Everything the post editor offers as choices: categories, series, members, publications. */
// Members pick existing categories and series for their own posts; editors manage them.
export const readPostOptions = createServerOnlyFn(async (identity: Identity) => {
  requireMember(identity, refuse);
  const db = websiteDb();
  const [categories, series, members, publications] = await Promise.all([
    db.postCategory.findMany({
      orderBy: [{ position: "asc" }, { nameZh: "asc" }],
      select: {
        id: true,
        slug: true,
        nameZh: true,
        nameEn: true,
        position: true,
        _count: { select: { posts: true } },
      },
    }),
    db.postSeries.findMany({
      orderBy: { titleZh: "asc" },
      select: {
        id: true,
        slug: true,
        titleZh: true,
        titleEn: true,
        descriptionZh: true,
        descriptionEn: true,
        _count: { select: { posts: true } },
      },
    }),
    db.member.findMany({
      orderBy: { displayName: "asc" },
      select: { id: true, displayName: true },
    }),
    db.publication.findMany({
      orderBy: [{ year: "desc" }, { title: "asc" }],
      take: 500,
      select: { id: true, title: true, year: true, type: true },
    }),
  ]);
  return {
    categories: categories.map(({ _count, ...category }) => ({ ...category, posts: _count.posts })),
    series: series.map(({ _count, ...entry }) => ({ ...entry, posts: _count.posts })),
    members,
    publications,
  };
});

export const applyTaxonomyChange = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = requireEditor(identity, refuse);
    const parsed = changeSchema.safeParse(input);
    if (!parsed.success) throw new TaxonomyError("INVALID");
    const change = parsed.data;
    const db = websiteDb();
    switch (change.action) {
      case "create-category": {
        const { action: _, ...data } = change;
        return (await db.postCategory.create({ data, select: { id: true } })).id;
      }
      case "update-category": {
        const { action: _, id, ...data } = change;
        await db.postCategory.update({ where: { id }, data });
        return id;
      }
      case "create-series": {
        const { action: _, ...data } = change;
        return (await db.postSeries.create({ data, select: { id: true } })).id;
      }
      case "update-series": {
        const { action: _, id, ...data } = change;
        await db.postSeries.update({ where: { id }, data });
        return id;
      }
      case "delete-category":
      case "delete-series": {
        // Deleting is never refused for use: the reviewed posts become uncategorized or leave
        // the series in the same transaction. Serializable turns a racing new reference into
        // a conflict instead of silently detaching a post nobody reviewed.
        const category = change.action === "delete-category";
        try {
          return await db.$transaction(
            async (tx) => {
              const using = category ? { categoryId: change.id } : { seriesId: change.id };
              if ((await tx.post.count({ where: using })) !== change.expectedPosts)
                throw new TaxonomyError("CONFLICT");
              await tx.post.updateMany({
                where: using,
                data: category ? { categoryId: null } : { seriesId: null, seriesPosition: null },
              });
              const where = { id: change.id, posts: { none: {} } };
              const result = category
                ? await tx.postCategory.deleteMany({ where })
                : await tx.postSeries.deleteMany({ where });
              if (result.count !== 1) throw new TaxonomyError("CONFLICT");
              await tx.contentAudit.create({
                data: {
                  ...auditActor(actor),
                  kind: category ? "category" : "series",
                  contentId: change.id,
                  action: "delete",
                  version: 0,
                },
              });
              return change.id;
            },
            { isolationLevel: "Serializable" },
          );
        } catch (error) {
          if (isWriteConflict(error)) throw new TaxonomyError("CONFLICT");
          throw error;
        }
      }
    }
  },
);

export const getPostOptions = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  try {
    return { state: "ready" as const, ...(await readPostOptions(await currentIdentity())) };
  } catch (error) {
    return { state: taxonomyFailure(error) };
  }
});

export const changePostTaxonomy = createServerFn({ method: "POST" })
  .validator(changeSchema)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      return { ok: true as const, id: await applyTaxonomyChange(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: taxonomyFailure(error) };
    }
  });
