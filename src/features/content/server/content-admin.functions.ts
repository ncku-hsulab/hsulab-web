import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { readOnlyRequest } from "@/app/read-only-request";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { createHash } from "node:crypto";
import { isWriteConflict } from "@/server/write-conflict.server";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import {
  auditActor,
  authoredBy,
  canEditAnyPost,
  canEditEveryPost,
  canEditPost,
  keepsSelfAsAuthor,
  ownItemsOnly,
  requireSessionMember,
  withSelfAsAuthor,
  type Actor,
} from "@/features/auth/server/permissions.server";
import {
  imagesMissingAlt,
  sanitizeRichHtml,
  type ImagePolicy,
} from "@/features/rich-text/server/rich-content.server";
import {
  imageUseCounts,
  placeableImages,
  releaseImageUses,
  syncImageUses,
} from "@/features/rich-text/server/content-images.server";
import { richTextLimits } from "@/features/rich-text/lib/rich-html-policy";
import { Locale, PostKind } from "@/generated/prisma/enums.js";
import type { Prisma } from "@/generated/prisma/client.js";
import {
  bodyFormatSchema,
  contentChangeSchema,
  contentFields,
  contentListSchema,
  contentPreviewSchema,
  contentReadSchema,
  type kindSchema,
} from "@/features/content/lib/content-admin-schema";
import { memberAuthorIds, notifyCollaborators } from "./collaboration-notify.server";

const changeSchema = contentChangeSchema;
const readSchema = contentReadSchema;
const listSchema = contentListSchema;
const fields = contentFields;

type Identity = Awaited<ReturnType<typeof currentIdentity>>;
type Kind = z.infer<typeof kindSchema>;
type Change = z.infer<typeof changeSchema>;
type ListInput = z.infer<typeof listSchema>;
type Code =
  | "SIGNED_OUT"
  | "FORBIDDEN"
  | "INVALID"
  | "CONFLICT"
  | "DUPLICATE_SLUG"
  | "TRANSLATION_EXISTS"
  | "AUTHOR_REQUIRED"
  | "ALT_REQUIRED"
  | "UNAVAILABLE";
type PostKindName = Exclude<Kind, "page">;
const postKinds = { blog: PostKind.BLOG, news: PostKind.NEWS } as const;
const locales = { zh: Locale.ZH, en: Locale.EN } as const;
const localeName = (value: Locale): "zh" | "en" => (value === Locale.EN ? "en" : "zh");

export class ContentError extends Error {
  constructor(
    public readonly code: Code,
    /** ALT_REQUIRED: the images without alternative text (1-based position in the body). */
    public readonly missingAlt?: { id: string; position: number }[],
  ) {
    super(code);
  }
}

/** Publishing needs alternative text on every image of a rich body. */
export const requireImageAlt = createServerOnlyFn(
  (format: z.infer<typeof bodyFormatSchema>, body: string) => {
    if (format !== "RICH_HTML") return;
    const missing = imagesMissingAlt(body);
    if (missing.length) throw new ContentError("ALT_REQUIRED", missing);
  },
);

/** Any website role signs in here; what it may reach is narrowed by `requireKind`. */
const contentActor = (identity: Identity): Actor =>
  requireSessionMember(identity, (code) => new ContentError(code));

/** Members reach blog posts only (and only their own); news and pages need an editor. */
function requireKind(actor: Actor, kind: Kind | "all") {
  if (ownItemsOnly(actor) && kind !== "blog" && kind !== "all") throw new ContentError("FORBIDDEN");
}

function validated<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ContentError("INVALID");
  return parsed.data;
}

function safeBody(
  format: z.infer<typeof bodyFormatSchema>,
  body: string,
  images: ImagePolicy = "stored",
): string {
  if (format === "PLAIN") {
    if (Array.from(body).length > richTextLimits.plainChars) throw new ContentError("INVALID");
    return body;
  }
  try {
    return sanitizeRichHtml(body, { images }).html;
  } catch {
    throw new ContentError("INVALID");
  }
}

/** A body as stored: rich bodies keep only the images the actor may place in this item. */
async function bodyForSave(
  tx: Prisma.TransactionClient,
  actor: Actor,
  subject: { kind: Kind; id: string } | null,
  format: z.infer<typeof bodyFormatSchema>,
  body: string,
): Promise<string> {
  if (format === "PLAIN") return safeBody(format, body);
  return safeBody(format, body, { known: await placeableImages(tx, actor, subject, [body]) });
}

/** The item's image uses follow its stored body (plain text never references images). */
async function syncBodyImages(
  tx: Prisma.TransactionClient,
  kind: Kind,
  id: string,
  format: z.infer<typeof bodyFormatSchema>,
  body: string,
) {
  await syncImageUses(tx, { kind, id }, format === "RICH_HTML" ? [body] : []);
}

/** The workspace error code for any failure of a content operation (logs unexpected ones). */
export const contentFailure = createServerOnlyFn((error: unknown) => {
  if (error instanceof ContentError) return error.code;
  if (error && typeof error === "object" && "code" in error && error.code === "P2002")
    return "DUPLICATE_SLUG" as const;
  // Unknown category, series, member or publication reference.
  if (error && typeof error === "object" && "code" in error && error.code === "P2003")
    return "INVALID" as const;
  console.error("Website content admin operation failed");
  return "UNAVAILABLE" as const;
});

function noStore() {
  setResponseHeader("Cache-Control", "private, no-store");
}

const kindOrder: Record<Kind, number> = { blog: 0, news: 1, page: 2 };
const pageSize = 25;

function beforeCursor(kind: Kind, cursor: NonNullable<ListInput["cursor"]>) {
  const updatedAt = new Date(cursor.updatedAt);
  if (kindOrder[kind] < kindOrder[cursor.kind]) return { updatedAt: { lt: updatedAt } };
  if (kindOrder[kind] > kindOrder[cursor.kind]) return { updatedAt: { lte: updatedAt } };
  return {
    OR: [{ updatedAt: { lt: updatedAt } }, { updatedAt, id: { lt: cursor.id } }],
  };
}

type PostOrganisation = {
  summary?: string | null;
  categoryId?: string | null;
  seriesId?: string | null;
  seriesPosition?: number | null;
  tags?: string[];
  authors?: { memberId: string | null; externalName: string | null }[];
  publicationIds?: string[];
};

function uniqueTags(tags: string[]) {
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Scalar organisation fields, only those present in the change. */
function postScalars(change: PostOrganisation) {
  if ((change.seriesPosition ?? null) !== null && change.seriesId === null)
    throw new ContentError("INVALID");
  return {
    ...(change.summary === undefined ? {} : { summary: change.summary || null }),
    ...(change.categoryId === undefined ? {} : { categoryId: change.categoryId }),
    ...(change.seriesId === undefined ? {} : { seriesId: change.seriesId }),
    ...(change.seriesPosition === undefined
      ? {}
      : { seriesPosition: change.seriesId === null ? null : change.seriesPosition }),
  };
}

/** Replaces authors, tags and related publications that are present in the change. */
async function writePostRelations(
  tx: Prisma.TransactionClient,
  postId: string,
  change: PostOrganisation,
) {
  if (change.authors) {
    if (
      change.authors.some((author) => (author.memberId === null) === (author.externalName === null))
    )
      throw new ContentError("INVALID");
    await tx.postAuthor.deleteMany({ where: { postId } });
    if (change.authors.length)
      await tx.postAuthor.createMany({
        data: change.authors.map((author, index) => ({ postId, position: index + 1, ...author })),
      });
  }
  if (change.tags) {
    await tx.postTag.deleteMany({ where: { postId } });
    const tags = uniqueTags(change.tags);
    if (tags.length) await tx.postTag.createMany({ data: tags.map((tag) => ({ postId, tag })) });
  }
  if (change.publicationIds) {
    await tx.postPublication.deleteMany({ where: { postId } });
    const ids = [...new Set(change.publicationIds)];
    if (ids.length)
      await tx.postPublication.createMany({
        data: ids.map((publicationId) => ({ postId, publicationId })),
      });
  }
}

export const listAdminContent = createServerOnlyFn(
  async (identity: Identity, input: unknown = {}) => {
    const actor = contentActor(identity);
    const parsed = validated(listSchema, input);
    requireKind(actor, parsed.kind);
    const { status, query, cursor } = parsed;
    const own = ownItemsOnly(actor);
    const mine = own || parsed.mine;
    const kind = own && parsed.kind === "all" ? "blog" : parsed.kind;
    const db = websiteDb();
    const select = {
      id: true,
      slug: true,
      title: true,
      status: true,
      version: true,
      updatedAt: true,
    } as const;
    const whereFor = (entryKind: Kind) => ({
      ...(status === "all" ? {} : { status }),
      ...(query
        ? {
            OR: [
              { title: { contains: query, mode: "insensitive" as const } },
              { slug: { contains: query, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(cursor ? { AND: [beforeCursor(entryKind, cursor)] } : {}),
    });
    const orderBy = [{ updatedAt: "desc" as const }, { id: "desc" as const }];
    // One item per article: its Chinese version, or the English one when there is no Chinese
    // version. Search and the status filter match either language of the article.
    const posts = async (postKind: PostKindName) => {
      if (kind !== "all" && kind !== postKind) return [];
      const enumKind = postKinds[postKind];
      const chinese = await db.post.findMany({
        where: { kind: enumKind, locale: Locale.ZH },
        select: { slug: true },
      });
      const { AND: after, ...filters } = whereFor(postKind);
      const matching =
        status !== "all" || query || mine
          ? await db.post.findMany({
              where: {
                kind: enumKind,
                ...filters,
                ...(mine ? authoredBy(actor.actorMemberId) : {}),
              },
              select: { slug: true },
            })
          : null;
      return db.post.findMany({
        where: {
          kind: enumKind,
          OR: [
            { locale: Locale.ZH },
            { locale: Locale.EN, slug: { notIn: chinese.map((row) => row.slug) } },
          ],
          ...(matching ? { slug: { in: matching.map((row) => row.slug) } } : {}),
          ...(after ? { AND: after } : {}),
        },
        select: { ...select, locale: true },
        orderBy,
        take: pageSize + 1,
      });
    };
    const [news, blogs, pages] = await Promise.all([
      posts("news"),
      posts("blog"),
      (kind === "all" || kind === "page") && !mine
        ? db.customPage.findMany({ where: whereFor("page"), select, orderBy, take: pageSize + 1 })
        : Promise.resolve([]),
    ]);
    const rows = [
      ...news.map((item) => ({ ...item, locale: localeName(item.locale), kind: "news" as const })),
      ...blogs.map((item) => ({ ...item, locale: localeName(item.locale), kind: "blog" as const })),
      ...pages.map((item) => ({ ...item, locale: null, kind: "page" as const })),
    ].sort(
      (a, b) =>
        b.updatedAt.getTime() - a.updatedAt.getTime() ||
        kindOrder[a.kind] - kindOrder[b.kind] ||
        (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
    );
    const page = rows.slice(0, pageSize);
    // Both language versions of each listed article, for its title and status per language.
    const versions = page.some((item) => item.kind !== "page")
      ? await db.post.findMany({
          where: {
            OR: (["news", "blog"] as const).map((postKind) => ({
              kind: postKinds[postKind],
              slug: { in: page.filter((item) => item.kind === postKind).map((item) => item.slug) },
            })),
          },
          select: { id: true, kind: true, slug: true, locale: true, title: true, status: true },
        })
      : [];
    const items = page.map((item) => ({
      ...item,
      updatedAt: item.updatedAt.toISOString(),
      languages:
        item.kind === "page"
          ? []
          : versions
              .filter((entry) => entry.kind === postKinds[item.kind] && entry.slug === item.slug)
              .map((entry) => ({
                id: entry.id,
                locale: localeName(entry.locale),
                title: entry.title,
                status: entry.status,
              }))
              .sort((a, b) => (a.locale === b.locale ? 0 : a.locale === "zh" ? -1 : 1)),
    }));
    const last = items.at(-1);
    return {
      items,
      viewer: { level: actor.level, memberId: actor.actorMemberId },
      nextCursor:
        rows.length > pageSize && last
          ? { kind: last.kind, id: last.id, updatedAt: last.updatedAt }
          : null,
    };
  },
);

export const readAdminContent = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const actor = contentActor(identity);
  const { kind, id } = validated(readSchema, input);
  requireKind(actor, kind);
  const db = websiteDb();
  // Someone else's post reads as missing, so its existence is not disclosed.
  if (kind !== "page" && !(await canEditPost(db, actor, id))) return null;
  const select = {
    id: true,
    slug: true,
    title: true,
    body: true,
    bodyFormat: true,
    status: true,
    version: true,
  } as const;
  const page =
    kind === "page"
      ? await db.customPage.findUnique({
          where: { id },
          select: {
            ...select,
            visibility: true,
            navigationLabel: true,
            menuPlacement: true,
            menuPosition: true,
          },
        })
      : null;
  const post =
    kind === "page"
      ? null
      : await db.post.findFirst({
          where: { id, kind: postKinds[kind] },
          select: {
            ...select,
            locale: true,
            summary: true,
            categoryId: true,
            seriesId: true,
            seriesPosition: true,
            authors: {
              orderBy: { position: "asc" },
              select: {
                memberId: true,
                externalName: true,
                member: { select: { displayName: true } },
              },
            },
            tags: { orderBy: { tag: "asc" }, select: { tag: true } },
            publications: { select: { publicationId: true } },
          },
        });
  const item = page ?? post;
  if (!item) return null;
  const translations = post
    ? await db.post.findMany({
        where: { kind: postKinds[kind as PostKindName], slug: post.slug, id: { not: post.id } },
        select: { id: true, locale: true, status: true },
      })
    : [];
  const events = await db.contentAudit.findMany({
    where: { kind, contentId: id },
    orderBy: { version: "desc" },
    take: 20,
    select: { id: true, action: true, version: true, actorMemberId: true, createdAt: true },
  });
  const members = await db.member.findMany({
    where: { id: { in: events.map((event) => event.actorMemberId) } },
    select: { id: true, displayName: true },
  });
  const names = new Map(members.map((member) => [member.id, member.displayName]));
  return {
    id: item.id,
    slug: item.slug,
    title: item.title,
    body: item.body,
    bodyFormat: item.bodyFormat,
    status: item.status,
    version: item.version,
    visibility: page?.visibility ?? "PUBLIC",
    navigationLabel: page?.navigationLabel ?? null,
    menuPlacement: page?.menuPlacement ?? "NONE",
    menuPosition: page?.menuPosition ?? 0,
    locale: post ? localeName(post.locale) : null,
    summary: post?.summary ?? null,
    categoryId: post?.categoryId ?? null,
    seriesId: post?.seriesId ?? null,
    seriesPosition: post?.seriesPosition ?? null,
    tags: post?.tags.map((entry) => entry.tag) ?? [],
    authors:
      post?.authors.map((author) => ({
        memberId: author.memberId,
        externalName: author.externalName,
        displayName: author.member?.displayName ?? author.externalName ?? "",
      })) ?? [],
    publicationIds: post?.publications.map((entry) => entry.publicationId) ?? [],
    translations: translations.map((entry) => ({
      id: entry.id,
      locale: localeName(entry.locale),
      status: entry.status,
    })),
    kind,
    history: events.map((event) => ({
      id: event.id,
      action: event.action,
      version: event.version,
      actor: names.get(event.actorMemberId) ?? "成員資料已移除",
      createdAt: event.createdAt.toISOString(),
    })),
  };
});

async function rememberPublishedSlugs(tx: Prisma.TransactionClient, kind: Kind, ids: string[]) {
  if (kind === "page") {
    const pages = await tx.customPage.findMany({
      where: { id: { in: ids }, status: "PUBLISHED", visibility: "PUBLIC" },
      select: { id: true, slug: true },
    });
    if (pages.length)
      await tx.pageSlugHistory.createMany({
        data: pages.map((page) => ({ pageId: page.id, slug: page.slug })),
        skipDuplicates: true,
      });
  } else {
    const posts = await tx.post.findMany({
      where: { kind: postKinds[kind], id: { in: ids }, status: "PUBLISHED" },
      select: { id: true, slug: true },
    });
    if (posts.length)
      await tx.postSlugHistory.createMany({
        data: posts.map((post) => ({ postId: post.id, slug: post.slug })),
        skipDuplicates: true,
      });
  }
}

async function draftImpact(tx: Prisma.TransactionClient, kind: Kind, id: string) {
  const row =
    kind === "page"
      ? await tx.customPage.findUnique({
          where: { id },
          include: { _count: { select: { slugHistory: true } } },
        })
      : await tx.post.findFirst({
          where: { id, kind: postKinds[kind] },
          include: {
            _count: {
              select: { slugHistory: true, authors: true, tags: true, publications: true },
            },
          },
        });
  if (!row) throw new ContentError("CONFLICT");
  const published = await tx.contentAudit.count({
    where: { kind, contentId: id, action: { in: ["publish", "unpublish"] } },
  });
  const translations =
    kind === "page"
      ? 0
      : await tx.post.count({ where: { kind: postKinds[kind], slug: row.slug, id: { not: id } } });
  const path = `/${kind === "blog" ? "blogs" : kind === "news" ? "news" : "pages"}/${row.slug}`;
  const incoming = await Promise.all([
    tx.post.count({
      where: { ...(kind === "page" ? {} : { id: { not: id } }), body: { contains: path } },
    }),
    tx.customPage.count({
      where: { ...(kind === "page" ? { id: { not: id } } : {}), body: { contains: path } },
    }),
    tx.publication.count({
      where: { OR: [{ body: { contains: path } }, { bodyEn: { contains: path } }] },
    }),
  ]).then((counts) => counts.reduce((sum, count) => sum + count, 0));
  const counts = {
    ...row._count,
    ...(await imageUseCounts(tx, { kind, id })),
    translations,
    incoming,
    navigation: "menuPlacement" in row && row.menuPlacement !== "NONE" ? 1 : 0,
    publicationHistory: published,
    publishedState: row.status === "PUBLISHED" ? 1 : 0,
  };
  return {
    title: row.title,
    version: row.version,
    counts,
    impactKey: createHash("sha256")
      .update(JSON.stringify({ kind, id, version: row.version, counts }))
      .digest("hex"),
  };
}

export const readDraftDeletion = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const actor = contentActor(identity);
  const { kind, id } = validated(readSchema, input);
  requireKind(actor, kind);
  return websiteDb().$transaction(
    async (tx) => {
      if (kind !== "page" && !(await canEditPost(tx, actor, id)))
        throw new ContentError("FORBIDDEN");
      return draftImpact(tx, kind, id);
    },
    { isolationLevel: "RepeatableRead" },
  );
});

export const getDraftDeletion = createServerFn({ method: "GET" })
  .validator(readSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, impact: await readDraftDeletion(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: contentFailure(error) };
    }
  });

export const applyContentChange = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const member = contentActor(identity);
  const change: Change = validated(changeSchema, input);
  const kind: Kind = change.kind;
  requireKind(member, kind);
  const actor = auditActor(member);
  const db = websiteDb();
  if (change.action === "update" && change.authors && !keepsSelfAsAuthor(member, change.authors))
    throw new ContentError("AUTHOR_REQUIRED");
  // `/blogs/series` is the series index, so no blog post may take that address.
  if ("slug" in change && kind === "blog" && change.slug === "series")
    throw new ContentError("INVALID");
  try {
    const apply = async (tx: Prisma.TransactionClient) => {
      // ponytail: serialize CMS slug ownership per kind; finer locks if concurrent editing grows.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`hsulab-content-slugs:${kind}`}, 0))::text`;
      // Ownership follows the stored authors, never the ones submitted with the change.
      if (
        change.action !== "create" &&
        kind !== "page" &&
        !(await canEditPost(tx, member, change.id))
      )
        throw new ContentError("FORBIDDEN");
      let renamed: { id: string; version: number }[] = [];
      if ("slug" in change) {
        if (kind === "page") {
          const history = await tx.pageSlugHistory.findUnique({ where: { slug: change.slug } });
          if (history && (change.action === "create" || history.pageId !== change.id))
            throw new ContentError("DUPLICATE_SLUG");
        } else {
          const original =
            change.action === "update"
              ? await tx.post.findFirst({
                  where: {
                    id: change.id,
                    kind: postKinds[kind],
                    version: change.version,
                    status: "DRAFT",
                  },
                  select: { slug: true },
                })
              : null;
          if (change.action === "update" && !original) throw new ContentError("CONFLICT");
          const group = await tx.post.findMany({
            where: { kind: postKinds[kind], slug: original?.slug ?? change.slug },
            select: { id: true, version: true },
          });
          // Creating with a group's slug makes the post that group's translation.
          if (
            change.action === "create" &&
            !(await canEditAnyPost(
              tx,
              member,
              group.map((row) => row.id),
            ))
          )
            throw new ContentError("FORBIDDEN");
          const history = await tx.postSlugHistory.findMany({
            where: { slug: change.slug, post: { kind: postKinds[kind] } },
            select: { postId: true, post: { select: { slug: true } } },
          });
          if (
            history.some((entry) =>
              change.action === "create"
                ? entry.post.slug !== change.slug
                : !group.some((row) => row.id === entry.postId),
            )
          )
            throw new ContentError("DUPLICATE_SLUG");
          if (change.action === "update" && original && original.slug !== change.slug) {
            if (
              await tx.post.count({
                where: {
                  kind: postKinds[kind],
                  slug: change.slug,
                  id: { notIn: group.map((row) => row.id) },
                },
              })
            )
              throw new ContentError("DUPLICATE_SLUG");
            renamed = group.filter((row) => row.id !== change.id);
            // Renaming moves every sibling's public address, so each must be the actor's to edit.
            if (
              !(await canEditEveryPost(
                tx,
                member,
                renamed.map((row) => row.id),
              ))
            )
              throw new ContentError("FORBIDDEN");
          }
        }
      }
      if (change.action === "create") {
        const data = {
          slug: change.slug,
          title: change.title,
          body: await bodyForSave(tx, member, null, change.bodyFormat, change.body),
          bodyFormat: change.bodyFormat,
        };
        let row: { id: string };
        if (kind === "page") {
          row = await tx.customPage.create({
            data: {
              ...data,
              visibility: change.visibility ?? "PUBLIC",
              navigationLabel: change.navigationLabel || null,
              menuPlacement: change.menuPlacement ?? "NONE",
              menuPosition: change.menuPosition ?? 0,
            },
            select: { id: true },
          });
        } else {
          row = await tx.post.create({
            data: {
              ...data,
              kind: postKinds[kind],
              locale: locales[change.locale ?? "zh"],
              ...postScalars(change),
            },
            select: { id: true },
          });
          // The writer is the default first author; a member always stays on the list.
          await writePostRelations(tx, row.id, {
            ...change,
            authors: change.authors
              ? withSelfAsAuthor(member, change.authors)
              : [{ memberId: actor.actorMemberId, externalName: null }],
          });
          await notifyCollaborators(tx, {
            subject: { type: "post", id: row.id },
            data: { title: change.title, kind },
            actorId: actor.actorMemberId,
            change: "create",
            before: [],
            after: await memberAuthorIds(tx, { type: "post", id: row.id }),
            version: 1,
          });
        }
        await syncBodyImages(tx, kind, row.id, data.bodyFormat, data.body);
        await tx.contentAudit.create({
          data: { ...actor, kind, contentId: row.id, action: "create", version: 1 },
        });
        return { kind, id: row.id, version: 1 };
      }

      const { id, version } = change;
      if (change.action === "delete") {
        if (kind === "page")
          await tx.$queryRaw`SELECT id FROM "CustomPage" WHERE id = ${id} FOR UPDATE`;
        else await tx.$queryRaw`SELECT id FROM "Post" WHERE id = ${id} FOR UPDATE`;
        const impact = await draftImpact(tx, kind, id);
        if (impact.version !== version || impact.impactKey !== change.impactKey)
          throw new ContentError("CONFLICT");
        const where = { id, version };
        const result =
          kind === "page"
            ? await tx.customPage.deleteMany({ where })
            : await tx.post.deleteMany({ where: { ...where, kind: postKinds[kind] } });
        if (result.count !== 1) throw new ContentError("CONFLICT");
        await releaseImageUses(tx, { kind, id });
        await tx.contentAudit.create({
          data: { ...actor, kind, contentId: id, action: "delete", version: version + 1 },
        });
        return { kind, id, version: version + 1 };
      }
      if (change.action === "translate") {
        if (kind === "page") throw new ContentError("INVALID");
        const source = await tx.post.findFirst({
          where: { id, kind: postKinds[kind], version },
          include: { authors: { orderBy: { position: "asc" } }, tags: true, publications: true },
        });
        if (!source) throw new ContentError("CONFLICT");
        const locale = source.locale === Locale.ZH ? Locale.EN : Locale.ZH;
        const exists = await tx.post.findFirst({
          where: { kind: source.kind, slug: source.slug, locale },
          select: { id: true },
        });
        if (exists) throw new ContentError("TRANSLATION_EXISTS");
        const row = await tx.post.create({
          data: {
            kind: source.kind,
            locale,
            slug: source.slug,
            title: source.title,
            summary: source.summary,
            body: source.body,
            bodyFormat: source.bodyFormat,
            categoryId: source.categoryId,
            seriesId: source.seriesId,
            seriesPosition: source.seriesPosition,
          },
          select: { id: true },
        });
        // The copied body uses the same images as its source.
        await syncBodyImages(tx, kind, row.id, source.bodyFormat, source.body);
        await writePostRelations(tx, row.id, {
          authors: source.authors.map(({ memberId, externalName }) => ({
            memberId,
            externalName,
          })),
          tags: source.tags.map((entry) => entry.tag),
          publicationIds: source.publications.map((entry) => entry.publicationId),
        });
        await tx.contentAudit.create({
          data: { ...actor, kind, contentId: row.id, action: "create", version: 1 },
        });
        return { kind, id: row.id, version: 1 };
      }

      if (change.action === "publish") {
        const select = { slug: true, title: true, body: true, bodyFormat: true } as const;
        const row =
          kind === "page"
            ? await tx.customPage.findUnique({ where: { id }, select })
            : await tx.post.findFirst({ where: { id, kind: postKinds[kind] }, select });
        if (!row) throw new ContentError("CONFLICT");
        validated(
          z.strictObject({
            slug: fields.slug,
            title: fields.title,
            body: fields.body,
            bodyFormat: bodyFormatSchema,
          }),
          row,
        );
        safeBody(row.bodyFormat, row.body);
        requireImageAlt(row.bodyFormat, row.body);
      }

      const subject = { type: "post" as const, id };
      const authorsBefore = kind === "page" ? [] : await memberAuthorIds(tx, subject);
      const historyIds = [id, ...renamed.map((row) => row.id)];
      // Also preserve public rows created by the existing seed/import tooling after migration.
      await rememberPublishedSlugs(tx, kind, historyIds);
      const where = {
        id,
        version,
        status: change.action === "unpublish" ? ("PUBLISHED" as const) : ("DRAFT" as const),
      };
      const savedBody =
        change.action === "update"
          ? await bodyForSave(tx, member, { kind, id }, change.bodyFormat, change.body)
          : "";
      const data =
        change.action === "update"
          ? {
              slug: change.slug,
              title: change.title,
              body: savedBody,
              bodyFormat: change.bodyFormat,
              version: { increment: 1 },
            }
          : {
              status: change.action === "publish" ? ("PUBLISHED" as const) : ("DRAFT" as const),
              publishedAt: change.action === "publish" ? new Date() : null,
              version: { increment: 1 },
            };
      const result =
        kind === "page"
          ? await tx.customPage.updateMany({
              where,
              data: {
                ...data,
                ...(change.action === "update"
                  ? {
                      ...(change.visibility === undefined ? {} : { visibility: change.visibility }),
                      ...(change.navigationLabel === undefined
                        ? {}
                        : { navigationLabel: change.navigationLabel || null }),
                      ...(change.menuPlacement === undefined
                        ? {}
                        : { menuPlacement: change.menuPlacement }),
                      ...(change.menuPosition === undefined
                        ? {}
                        : { menuPosition: change.menuPosition }),
                    }
                  : {}),
              },
            })
          : await tx.post.updateMany({
              where: { ...where, kind: postKinds[kind] },
              data: {
                ...data,
                ...(change.action === "update"
                  ? {
                      ...(change.locale === undefined ? {} : { locale: locales[change.locale] }),
                      ...postScalars(change),
                    }
                  : {}),
              },
            });
      if (result.count !== 1) throw new ContentError("CONFLICT");
      if (change.action === "update")
        await syncBodyImages(tx, kind, id, change.bodyFormat, savedBody);
      if (change.action === "update" && kind !== "page" && renamed.length) {
        // A translation group retains one slug. Bump sibling versions so stale editors conflict.
        await tx.post.updateMany({
          where: { id: { in: renamed.map((row) => row.id) } },
          data: { slug: change.slug, version: { increment: 1 } },
        });
        await tx.contentAudit.createMany({
          data: renamed.map((row) => ({
            ...actor,
            kind,
            contentId: row.id,
            action: "update",
            version: row.version + 1,
          })),
        });
      }
      if (change.action === "update" && kind !== "page") await writePostRelations(tx, id, change);
      if (kind !== "page") {
        const post = await tx.post.findUniqueOrThrow({ where: { id }, select: { title: true } });
        await notifyCollaborators(tx, {
          subject,
          data: { title: post.title, kind },
          actorId: actor.actorMemberId,
          change: change.action,
          before: authorsBefore,
          after: await memberAuthorIds(tx, subject),
          version: version + 1,
        });
      }
      await rememberPublishedSlugs(tx, kind, historyIds);
      await tx.contentAudit.create({
        data: { ...actor, kind, contentId: id, action: change.action, version: version + 1 },
      });
      return { kind, id, version: version + 1 };
    };
    return await db.$transaction(apply, {
      isolationLevel: change.action === "delete" ? "Serializable" : "ReadCommitted",
    });
  } catch (error) {
    if (change.action === "delete" && isWriteConflict(error)) throw new ContentError("CONFLICT");
    if (error instanceof ContentError) throw error;
    throw new ContentError(contentFailure(error));
  }
});

/** The body as it would be stored, for any signed-in website role. */
export const renderContentPreview = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = contentActor(identity);
    const data = validated(contentPreviewSchema, input);
    const body = await bodyForSave(websiteDb(), actor, null, data.bodyFormat, data.body);
    return {
      html: data.bodyFormat === "RICH_HTML" ? body : null,
      text: data.bodyFormat === "PLAIN" ? body : null,
    };
  },
);

export const getAdminContent = createServerFn({ method: "GET" })
  .validator(listSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        state: "ready" as const,
        ...(await listAdminContent(await currentIdentity(), data)),
      };
    } catch (error) {
      return { state: contentFailure(error), items: [], nextCursor: null };
    }
  });

export const getAdminContentItem = createServerFn({ method: "GET" })
  .validator(readSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      const item = await readAdminContent(await currentIdentity(), data);
      return item ? { state: "ready" as const, item } : { state: "not-found" as const };
    } catch (error) {
      return { state: contentFailure(error) };
    }
  });

export const changeAdminContent = createServerFn({ method: "POST" })
  .validator(changeSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, item: await applyContentChange(await currentIdentity(), data) };
    } catch (error) {
      return {
        ok: false as const,
        error: contentFailure(error),
        ...(error instanceof ContentError && error.missingAlt
          ? { missingAlt: error.missingAlt }
          : {}),
      };
    }
  });

export const previewAdminContent = createServerFn({ method: "POST" })
  .middleware([readOnlyRequest])
  .validator(contentPreviewSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, ...(await renderContentPreview(await currentIdentity(), data)) };
    } catch (error) {
      return { ok: false as const, error: contentFailure(error) };
    }
  });
