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
  contentDeletionReadSchema,
  type kindSchema,
} from "@/features/content/lib/content-admin-schema";
import { memberAuthorIds, notifyCollaborators } from "./collaboration-notify.server";
import {
  bumpPublishedVersion,
  dropRevision,
  followRename,
  liveReferences,
  mergeEdit,
  readRevision,
  revisedIds,
  revisionImageSubject,
  saveRevision,
  storedFields,
  uniqueTags,
  type EditFields,
} from "./content-revisions.server";
import { FixedWindowLimiter } from "@/server/rate-limit.server";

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
  | "RATE_LIMIT"
  | "UNAVAILABLE";

/** Body previews run the sanitiser, so each member gets a steady, small number of them. */
const previewsPerMember = new FixedWindowLimiter(300, 60_000);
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
    // Published items with unpublished changes (their updatedAt stays the public one).
    const [revisedPosts, revisedPages] = await Promise.all([
      revisedIds(
        db,
        "blog",
        versions.map((entry) => entry.id),
      ),
      revisedIds(
        db,
        "page",
        page.filter((item) => item.kind === "page").map((item) => item.id),
      ),
    ]);
    const items = page.map((item) => ({
      ...item,
      updatedAt: item.updatedAt.toISOString(),
      revision: (item.kind === "page" ? revisedPages : revisedPosts).has(item.id),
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
                revision: revisedPosts.has(entry.id),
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
  // A published item opens on its draft revision when it has one; the published row stays
  // what visitors see (`published`).
  const stored = item.status === "PUBLISHED" ? await readRevision(db, kind, id) : null;
  const revision = stored ? (await liveReferences(db, stored.fields)).fields : null;
  const members = await db.member.findMany({
    where: {
      id: {
        in: [
          ...events.map((event) => event.actorMemberId),
          ...(stored ? [stored.editorMemberId] : []),
          ...(revision?.authors ?? []).flatMap((author) =>
            author.memberId ? [author.memberId] : [],
          ),
        ],
      },
    },
    select: { id: true, displayName: true },
  });
  const names = new Map(members.map((member) => [member.id, member.displayName]));
  const authors = revision
    ? (revision.authors ?? []).map((author) => ({
        ...author,
        displayName:
          (author.memberId ? names.get(author.memberId) : author.externalName) ??
          author.externalName ??
          "",
      }))
    : (post?.authors.map((author) => ({
        memberId: author.memberId,
        externalName: author.externalName,
        displayName: author.member?.displayName ?? author.externalName ?? "",
      })) ?? []);
  return {
    id: item.id,
    slug: revision?.slug ?? item.slug,
    title: revision?.title ?? item.title,
    body: revision?.body ?? item.body,
    bodyFormat: revision?.bodyFormat ?? item.bodyFormat,
    status: item.status,
    version: item.version,
    visibility: revision?.visibility ?? page?.visibility ?? "PUBLIC",
    navigationLabel: revision
      ? (revision.navigationLabel ?? null)
      : (page?.navigationLabel ?? null),
    menuPlacement: revision?.menuPlacement ?? page?.menuPlacement ?? "NONE",
    menuPosition: revision?.menuPosition ?? page?.menuPosition ?? 0,
    locale: revision?.locale ?? (post ? localeName(post.locale) : null),
    summary: revision ? (revision.summary ?? null) : (post?.summary ?? null),
    categoryId: revision ? (revision.categoryId ?? null) : (post?.categoryId ?? null),
    seriesId: revision ? (revision.seriesId ?? null) : (post?.seriesId ?? null),
    seriesPosition: revision ? (revision.seriesPosition ?? null) : (post?.seriesPosition ?? null),
    tags: revision?.tags ?? post?.tags.map((entry) => entry.tag) ?? [],
    authors,
    publicationIds:
      revision?.publicationIds ?? post?.publications.map((entry) => entry.publicationId) ?? [],
    // Where and in which language visitors read it now; null while it is a draft.
    published:
      item.status === "PUBLISHED"
        ? { slug: item.slug, title: item.title, locale: post ? localeName(post.locale) : null }
        : null,
    // Unpublished changes of a published item: 發布更新 makes them public.
    revision: stored
      ? {
          updatedAt: stored.updatedAt.toISOString(),
          editor: names.get(stored.editorMemberId) ?? "成員資料已移除",
        }
      : null,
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
    where: { kind, contentId: id, action: { in: ["publish", "publish-update", "unpublish"] } },
  });
  const [images, revision] = await Promise.all([
    imageUseCounts(tx, { kind, id }, revisionImageSubject(kind, id)),
    tx.contentRevision.count({ where: kind === "page" ? { pageId: id } : { postId: id } }),
  ]);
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
    ...images,
    revision,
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

type DeletionScope = "version" | "article";

/**
 * The impact of a deletion and the versions it removes. One version reads as `draftImpact`
 * (the editor's delete keeps its key). `article` takes every language of a post: the counts
 * add up, no translation stays, `languages` says how many go, and the key covers each version.
 */
async function deletionImpact(
  tx: Prisma.TransactionClient,
  kind: Kind,
  id: string,
  scope: DeletionScope = "version",
) {
  const ids = await deletionTargets(tx, kind, id, scope);
  const impacts: Awaited<ReturnType<typeof draftImpact>>[] = [];
  for (const target of ids) impacts.push(await draftImpact(tx, kind, target));
  const targets = ids.map((target, index) => ({ id: target, version: impacts[index]!.version }));
  const first = impacts[0]!;
  if (impacts.length === 1)
    return { ...first, counts: first.counts as Record<string, number>, targets };
  const counts: Record<string, number> = {};
  for (const impact of impacts)
    for (const [key, value] of Object.entries(impact.counts))
      counts[key] = (counts[key] ?? 0) + value;
  counts.translations = 0;
  counts.languages = impacts.length;
  return {
    title: first.title,
    version: first.version,
    counts,
    impactKey: createHash("sha256")
      .update(JSON.stringify({ kind, scope, targets, counts }))
      .digest("hex"),
    targets,
  };
}

/** `id` first, then the other language versions it takes along. */
async function deletionTargets(
  tx: Prisma.TransactionClient,
  kind: Kind,
  id: string,
  scope: DeletionScope,
): Promise<string[]> {
  if (kind === "page" || scope !== "article") return [id];
  const row = await tx.post.findFirst({
    where: { id, kind: postKinds[kind] },
    select: { slug: true },
  });
  if (!row) throw new ContentError("CONFLICT");
  const group = await tx.post.findMany({
    where: { kind: postKinds[kind], slug: row.slug, id: { not: id } },
    select: { id: true },
    orderBy: { locale: "asc" },
  });
  return [id, ...group.map((post) => post.id)];
}

/** Ownership for every version a deletion takes (a member deletes only their own). */
async function requireDeletable(
  tx: Prisma.TransactionClient,
  actor: ReturnType<typeof contentActor>,
  kind: Kind,
  ids: string[],
) {
  if (kind === "page") return;
  for (const id of ids)
    if (!(await canEditPost(tx, actor, id))) throw new ContentError("FORBIDDEN");
}

export const readDraftDeletion = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const actor = contentActor(identity);
  const { kind, id, scope } = validated(contentDeletionReadSchema, input);
  requireKind(actor, kind);
  return websiteDb().$transaction(
    async (tx) => {
      await requireDeletable(
        tx,
        actor,
        kind,
        await deletionTargets(tx, kind, id, scope ?? "version"),
      );
      const { targets: _, ...impact } = await deletionImpact(tx, kind, id, scope);
      return impact;
    },
    { isolationLevel: "RepeatableRead" },
  );
});

export const getDraftDeletion = createServerFn({ method: "GET" })
  .validator(contentDeletionReadSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, impact: await readDraftDeletion(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: contentFailure(error) };
    }
  });

type Target = {
  id: string;
  slug: string;
  status: "DRAFT" | "PUBLISHED";
  version: number;
  locale: "zh" | "en" | null;
};

/** The item at `version`; anything else (missing, changed meanwhile) is a conflict. */
async function loadTarget(
  tx: Prisma.TransactionClient,
  kind: Kind,
  id: string,
  version: number,
): Promise<Target> {
  const select = { id: true, slug: true, status: true, version: true } as const;
  const row =
    kind === "page"
      ? await tx.customPage
          .findUnique({ where: { id }, select })
          .then((page) => page && { ...page, locale: null })
      : await tx.post
          .findFirst({ where: { id, kind: postKinds[kind] }, select: { ...select, locale: true } })
          .then((post) => post && { ...post, locale: localeName(post.locale) });
  if (!row || row.version !== version) throw new ContentError("CONFLICT");
  return row;
}

/**
 * Address rules for giving `target` (null: a new item) the slug and language in `next`.
 * Returns the translation siblings that move with a renamed slug. Writes nothing, so a draft
 * revision is held to the same rules when it is saved and again when it is published.
 */
async function addressRules(
  tx: Prisma.TransactionClient,
  member: Actor,
  kind: Kind,
  target: Target | null,
  next: { slug: string; locale?: "zh" | "en" | null },
): Promise<{ id: string; version: number }[]> {
  if (kind === "page") {
    const history = await tx.pageSlugHistory.findUnique({ where: { slug: next.slug } });
    if (history && history.pageId !== target?.id) throw new ContentError("DUPLICATE_SLUG");
    if (
      target &&
      (await tx.customPage.count({ where: { slug: next.slug, id: { not: target.id } } }))
    )
      throw new ContentError("DUPLICATE_SLUG");
    return [];
  }
  const group = await tx.post.findMany({
    where: { kind: postKinds[kind], slug: target?.slug ?? next.slug },
    select: { id: true, version: true, status: true },
  });
  // Creating with a group's slug makes the post that group's translation.
  if (
    !target &&
    !(await canEditAnyPost(
      tx,
      member,
      group.map((row) => row.id),
    ))
  )
    throw new ContentError("FORBIDDEN");
  const history = await tx.postSlugHistory.findMany({
    where: { slug: next.slug, post: { kind: postKinds[kind] } },
    select: { postId: true, post: { select: { slug: true } } },
  });
  if (
    history.some((entry) =>
      target ? !group.some((row) => row.id === entry.postId) : entry.post.slug !== next.slug,
    )
  )
    throw new ContentError("DUPLICATE_SLUG");
  if (!target) return [];
  let renamed: { id: string; version: number }[] = [];
  if (target.slug !== next.slug) {
    if (
      await tx.post.count({
        where: {
          kind: postKinds[kind],
          slug: next.slug,
          id: { notIn: group.map((row) => row.id) },
        },
      })
    )
      throw new ContentError("DUPLICATE_SLUG");
    // A draft save must never move a published sibling, including through the API.
    if (target.status === "DRAFT" && group.some((row) => row.status === "PUBLISHED"))
      throw new ContentError("CONFLICT");
    renamed = group.filter((row) => row.id !== target.id);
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
  // One version per language at an address.
  const locale = next.locale ?? target.locale;
  if (
    locale &&
    (await tx.post.count({
      where: {
        kind: postKinds[kind],
        locale: locales[locale],
        id: { not: target.id },
        OR: [{ slug: next.slug }, { id: { in: renamed.map((row) => row.id) } }],
      },
    }))
  )
    throw new ContentError("DUPLICATE_SLUG");
  return renamed;
}

/**
 * Writes `edit` onto the item's own row (a draft's edit, or a revision being published or
 * folded back into a draft), moving renamed translation siblings along. The caller checked
 * the address rules, and records slug history, notifications and the audit entry.
 */
async function writeItem(
  tx: Prisma.TransactionClient,
  member: Actor,
  kind: Kind,
  target: Target,
  edit: EditFields,
  renamed: { id: string; version: number }[],
  status: "DRAFT" | "PUBLISHED" = target.status,
) {
  const { id, version } = target;
  const savedBody = await bodyForSave(tx, member, { kind, id }, edit.bodyFormat, edit.body);
  const data = {
    slug: edit.slug,
    title: edit.title,
    body: savedBody,
    bodyFormat: edit.bodyFormat,
    version: { increment: 1 },
    ...(status === target.status
      ? {}
      : { status, publishedAt: status === "DRAFT" ? null : new Date() }),
  };
  const where = { id, version, status: target.status };
  const result =
    kind === "page"
      ? await tx.customPage.updateMany({
          where,
          data: {
            ...data,
            ...(edit.visibility === undefined ? {} : { visibility: edit.visibility }),
            ...(edit.navigationLabel === undefined
              ? {}
              : { navigationLabel: edit.navigationLabel || null }),
            ...(edit.menuPlacement === undefined ? {} : { menuPlacement: edit.menuPlacement }),
            ...(edit.menuPosition === undefined ? {} : { menuPosition: edit.menuPosition }),
          },
        })
      : await tx.post.updateMany({
          where: { ...where, kind: postKinds[kind] },
          data: {
            ...data,
            ...(edit.locale === undefined ? {} : { locale: locales[edit.locale] }),
            ...postScalars(edit),
          },
        });
  if (result.count !== 1) throw new ContentError("CONFLICT");
  await syncBodyImages(tx, kind, id, edit.bodyFormat, savedBody);
  if (kind !== "page" && renamed.length) {
    // A translation group retains one slug. Bump sibling versions so stale editors conflict.
    await tx.post.updateMany({
      where: { id: { in: renamed.map((row) => row.id) } },
      data: { slug: edit.slug, version: { increment: 1 } },
    });
    await followRename(
      tx,
      renamed.map((row) => row.id),
      target.slug,
      edit.slug,
    );
    await tx.contentAudit.createMany({
      data: renamed.map((row) => ({
        ...auditActor(member),
        kind,
        contentId: row.id,
        action: "update",
        version: row.version + 1,
      })),
    });
  }
  if (kind !== "page") await writePostRelations(tx, id, edit);
}

/** A published item's revision as it would be published (validated, references live). */
async function publishableRevision(tx: Prisma.TransactionClient, kind: Kind, id: string) {
  const stored = await readRevision(tx, kind, id);
  if (!stored) return null;
  const { fields } = await liveReferences(tx, stored.fields);
  safeBody(fields.bodyFormat, fields.body);
  return fields;
}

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
  if (change.action === "update" || change.action === "create") {
    postScalars(change);
    // Each author is a member or an external name, never both or neither.
    if (
      change.authors?.some(
        (author) => (author.memberId === null) === (author.externalName === null),
      )
    )
      throw new ContentError("INVALID");
  }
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
      const subject = { type: "post" as const, id: change.action === "create" ? "" : change.id };
      const authorsNow = async () => (kind === "page" ? [] : memberAuthorIds(tx, subject));
      const announce = async (
        what: "update" | "publish" | "publish-update" | "unpublish",
        before: string[],
        version: number,
      ) => {
        if (kind === "page") return;
        const post = await tx.post.findUniqueOrThrow({
          where: { id: subject.id },
          select: { title: true },
        });
        await notifyCollaborators(tx, {
          subject,
          data: { title: post.title, kind },
          actorId: actor.actorMemberId,
          change: what,
          before,
          after: await authorsNow(),
          version,
        });
      };
      const audit = (action: string, id: string, version: number) =>
        tx.contentAudit.create({ data: { ...actor, kind, contentId: id, action, version } });

      if (change.action === "create") {
        await addressRules(tx, member, kind, null, change);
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
        await audit("create", row.id, 1);
        return { kind, id: row.id, version: 1 };
      }

      const { id, version } = change;
      if (change.action === "delete") {
        const ids = await deletionTargets(tx, kind, id, change.scope ?? "version");
        // The other languages are checked like the row itself: a member deletes only their own.
        await requireDeletable(tx, member, kind, ids.slice(1));
        if (kind === "page")
          await tx.$queryRaw`SELECT id FROM "CustomPage" WHERE id = ${id} FOR UPDATE`;
        else await tx.$queryRaw`SELECT id FROM "Post" WHERE id = ANY(${ids}) FOR UPDATE`;
        const impact = await deletionImpact(tx, kind, id, change.scope);
        if (impact.version !== version || impact.impactKey !== change.impactKey)
          throw new ContentError("CONFLICT");
        for (const target of impact.targets) {
          const where = { id: target.id, version: target.version };
          // The revision row goes with the item (foreign key); its images' uses are ours to drop.
          await dropRevision(tx, kind, target.id);
          const result =
            kind === "page"
              ? await tx.customPage.deleteMany({ where })
              : await tx.post.deleteMany({ where: { ...where, kind: postKinds[kind] } });
          if (result.count !== 1) throw new ContentError("CONFLICT");
          await releaseImageUses(tx, { kind, id: target.id });
          await audit("delete", target.id, target.version + 1);
        }
        return { kind, id, version: version + 1 };
      }
      if (change.action === "translate") {
        if (kind === "page") throw new ContentError("INVALID");
        const source = await tx.post.findFirst({
          where: { id, kind: postKinds[kind], version },
          select: { kind: true, slug: true, locale: true, status: true },
        });
        if (!source) throw new ContentError("CONFLICT");
        const locale = source.locale === Locale.ZH ? Locale.EN : Locale.ZH;
        const exists = await tx.post.findFirst({
          where: { kind: source.kind, slug: source.slug, locale },
          select: { id: true },
        });
        if (exists) throw new ContentError("TRANSLATION_EXISTS");
        // The translation joins the group at its current address and starts from what the
        // editor shows: a published post's unpublished changes included.
        const revision = source.status === "PUBLISHED" ? await readRevision(tx, kind, id) : null;
        const copy = revision
          ? (await liveReferences(tx, revision.fields)).fields
          : await storedFields(tx, kind, id);
        const row = await tx.post.create({
          data: {
            kind: source.kind,
            locale,
            slug: source.slug,
            title: copy.title,
            summary: copy.summary ?? null,
            body: copy.body,
            bodyFormat: copy.bodyFormat,
            categoryId: copy.categoryId ?? null,
            seriesId: copy.seriesId ?? null,
            seriesPosition: copy.seriesPosition ?? null,
          },
          select: { id: true },
        });
        // The copied body uses the same images as its source.
        await syncBodyImages(tx, kind, row.id, copy.bodyFormat, copy.body);
        await writePostRelations(tx, row.id, {
          authors: copy.authors ?? [],
          tags: copy.tags ?? [],
          publicationIds: copy.publicationIds ?? [],
        });
        await audit("create", row.id, 1);
        return { kind, id: row.id, version: 1 };
      }

      const target = await loadTarget(tx, kind, id, version);
      const authorsBefore = await authorsNow();
      if (change.action === "update") {
        const { action: _action, kind: _kind, id: _id, version: _version, ...edit } = change;
        if (target.status === "PUBLISHED") {
          // The public row stays as it is; the edit becomes the item's draft revision.
          const base =
            (await readRevision(tx, kind, id))?.fields ?? (await storedFields(tx, kind, id));
          const merged = mergeEdit(kind, base, edit);
          await addressRules(tx, member, kind, target, merged);
          const live = await liveReferences(tx, merged);
          // Unknown category, series, member or output, as a draft's foreign keys would say.
          if (live.dropped) throw new ContentError("INVALID");
          merged.body = await bodyForSave(tx, member, { kind, id }, merged.bodyFormat, merged.body);
          if (!(await bumpPublishedVersion(tx, kind, id, version)))
            throw new ContentError("CONFLICT");
          await saveRevision(tx, kind, id, merged, actor.actorMemberId);
          await announce("update", authorsBefore, version + 1);
          await audit("revise", id, version + 1);
          return { kind, id, version: version + 1 };
        }
        const renamed = await addressRules(tx, member, kind, target, edit);
        const historyIds = [id, ...renamed.map((row) => row.id)];
        // Also preserve public rows created by the existing seed/import tooling after migration.
        await rememberPublishedSlugs(tx, kind, historyIds);
        await writeItem(tx, member, kind, target, edit, renamed);
        // A revision left on a draft (only an older release unpublishing could leave one).
        await dropRevision(tx, kind, id);
        await rememberPublishedSlugs(tx, kind, historyIds);
        await announce("update", authorsBefore, version + 1);
        await audit("update", id, version + 1);
        return { kind, id, version: version + 1 };
      }

      if (change.action === "publish-update" || change.action === "discard") {
        if (target.status !== "PUBLISHED") throw new ContentError("CONFLICT");
        if (change.action === "discard") {
          if (!(await readRevision(tx, kind, id))) throw new ContentError("CONFLICT");
          if (!(await bumpPublishedVersion(tx, kind, id, version)))
            throw new ContentError("CONFLICT");
          await dropRevision(tx, kind, id);
          await audit("discard", id, version + 1);
          return { kind, id, version: version + 1 };
        }
        const edit = await publishableRevision(tx, kind, id);
        if (!edit) throw new ContentError("CONFLICT");
        validated(z.strictObject({ slug: fields.slug, title: fields.title, body: fields.body }), {
          slug: edit.slug,
          title: edit.title,
          body: edit.body,
        });
        requireImageAlt(edit.bodyFormat, edit.body);
        if (edit.authors && !keepsSelfAsAuthor(member, edit.authors))
          throw new ContentError("AUTHOR_REQUIRED");
        const renamed = await addressRules(tx, member, kind, target, edit);
        const historyIds = [id, ...renamed.map((row) => row.id)];
        // The address being replaced keeps redirecting to the item.
        await rememberPublishedSlugs(tx, kind, historyIds);
        await writeItem(tx, member, kind, target, edit, renamed);
        await dropRevision(tx, kind, id);
        await rememberPublishedSlugs(tx, kind, historyIds);
        await announce("publish-update", authorsBefore, version + 1);
        await audit("publish-update", id, version + 1);
        return { kind, id, version: version + 1 };
      }

      if (change.action === "publish") {
        if (target.status !== "DRAFT") throw new ContentError("CONFLICT");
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
        // A revision left on a draft is not what the editor showed; it never goes public.
        await dropRevision(tx, kind, id);
      }

      // Publish a draft, or take a published item down. Its unpublished changes stay: they
      // become the draft, as the editor already showed them.
      const historyIds = [id];
      await rememberPublishedSlugs(tx, kind, historyIds);
      const pending =
        change.action === "unpublish" && target.status === "PUBLISHED"
          ? await publishableRevision(tx, kind, id)
          : null;
      if (pending) {
        if (pending.authors && !keepsSelfAsAuthor(member, pending.authors))
          throw new ContentError("AUTHOR_REQUIRED");
        // Taking a translation down cannot publish its proposed rename on a live sibling.
        if (
          kind !== "page" &&
          pending.slug !== target.slug &&
          (await tx.post.count({
            where: {
              kind: postKinds[kind],
              slug: target.slug,
              id: { not: id },
              status: "PUBLISHED",
            },
          }))
        )
          pending.slug = target.slug;
        const renamed = await addressRules(tx, member, kind, target, pending);
        historyIds.push(...renamed.map((row) => row.id));
        await rememberPublishedSlugs(tx, kind, historyIds);
        await writeItem(tx, member, kind, target, pending, renamed, "DRAFT");
        await dropRevision(tx, kind, id);
      } else {
        const where = {
          id,
          version,
          status: change.action === "unpublish" ? ("PUBLISHED" as const) : ("DRAFT" as const),
        };
        const data = {
          status: change.action === "publish" ? ("PUBLISHED" as const) : ("DRAFT" as const),
          publishedAt: change.action === "publish" ? new Date() : null,
          version: { increment: 1 },
        };
        const result =
          kind === "page"
            ? await tx.customPage.updateMany({ where, data })
            : await tx.post.updateMany({ where: { ...where, kind: postKinds[kind] }, data });
        if (result.count !== 1) throw new ContentError("CONFLICT");
      }
      await announce(change.action, authorsBefore, version + 1);
      await rememberPublishedSlugs(tx, kind, historyIds);
      await audit(change.action, id, version + 1);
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
    if (previewsPerMember.take(actor.actorMemberId)) throw new ContentError("RATE_LIMIT");
    const data = validated(contentPreviewSchema, input);
    const body = await bodyForSave(websiteDb(), actor, null, data.bodyFormat, data.body);
    return {
      html: data.bodyFormat === "RICH_HTML" ? body : null,
      text: data.bodyFormat === "PLAIN" ? body : null,
    };
  },
);

/**
 * A line or two of each listed article for the workspace list (its summary, else the start of
 * its text). Only the workspace reads it; the API's list stays as its contract says.
 */
async function withExcerpts<T extends { id: string; kind: "news" | "blog" | "page" }>(
  items: T[],
): Promise<(T & { excerpt: string | null })[]> {
  const ids = items.filter((item) => item.kind !== "page").map((item) => item.id);
  const rows = ids.length
    ? await websiteDb().post.findMany({
        where: { id: { in: ids } },
        select: { id: true, summary: true, body: true, bodyFormat: true },
      })
    : [];
  const excerpts = new Map(
    rows.map((row) => {
      const text = (
        row.summary || (row.bodyFormat === "RICH_HTML" ? sanitizeRichHtml(row.body).text : row.body)
      )
        .replace(/\s+/g, " ")
        .trim();
      return [row.id, Array.from(text).slice(0, 140).join("") || null] as const;
    }),
  );
  return items.map((item) => ({ ...item, excerpt: excerpts.get(item.id) ?? null }));
}

export const getAdminContent = createServerFn({ method: "GET" })
  .validator(listSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      const listed = await listAdminContent(await currentIdentity(), data);
      return {
        state: "ready" as const,
        ...listed,
        items: await withExcerpts(listed.items),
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
