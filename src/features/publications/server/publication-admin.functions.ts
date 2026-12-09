import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { readOnlyRequest } from "@/app/read-only-request";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { createHash } from "node:crypto";
import { CrossrefError, crossrefPaper, searchCrossrefPapers } from "./crossref.server";
import { websiteDb } from "@/server/db.server";
import {
  memberAuthorIds,
  notifyCollaborators,
} from "@/features/content/server/collaboration-notify.server";
import { isWriteConflict } from "@/server/write-conflict.server";
import { newId } from "@/server/ids.server";
import { changeSlug, freeSlug, SlugError } from "@/server/public-slugs.server";
import { publicationSlugBase } from "@/lib/public-slug";
import type { Prisma } from "@/generated/prisma/client.js";
import { currentIdentity } from "@/features/auth/server/identity.server";
import {
  auditActor,
  authoredBy,
  canEditPublication,
  keepsSelfAsAuthor,
  ownItemsOnly,
  requireEditor,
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
import {
  publicationAfter,
  publicationOrderBy,
} from "@/features/publications/lib/publication-list-params";
import {
  doiSchema,
  paperSearchSchema,
  publicationBodySchema as bodySchema,
  publicationChangeSchema as changeSchema,
  publicationIdSchema as memberId,
  publicationListSchema as listSchema,
  publicationTarget as target,
} from "@/features/publications/lib/publication-admin-schema";
import { FixedWindowLimiter } from "@/server/rate-limit.server";

function cleanBody(body: string | null, images: ImagePolicy = "stored"): string | null {
  if (!body || body === "<p></p>") return null;
  try {
    return sanitizeRichHtml(body, { images }).html;
  } catch {
    throw new PublicationError("INVALID");
  }
}

type Identity = Awaited<ReturnType<typeof currentIdentity>>;
type Code =
  | "SIGNED_OUT"
  | "FORBIDDEN"
  | "INVALID"
  | "CONFLICT"
  | "DUPLICATE_DOI"
  | "DUPLICATE_SLUG"
  | "NOT_FOUND"
  | "AUTHOR_REQUIRED"
  | "RATE_LIMIT"
  | "UNSUPPORTED"
  | "ALT_REQUIRED"
  | "UNAVAILABLE";

export class PublicationError extends Error {
  constructor(
    public readonly code: Code,
    /** ALT_REQUIRED: images without alternative text, per body field (1-based position). */
    public readonly missingAlt?: { field: "body" | "bodyEn"; id: string; position: number }[],
  ) {
    super(code);
  }
}

/** Any member works on outputs; members are limited to the ones they author. */
const member = (identity: Identity): Actor =>
  requireSessionMember(identity, (code) => new PublicationError(code));

function validated<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new PublicationError("INVALID");
  return result.data;
}

/** The workspace error code for any failure of an output operation (logs unexpected ones). */
export const publicationFailure = createServerOnlyFn((error: unknown): Code => {
  if (error instanceof PublicationError) return error.code;
  if (error instanceof CrossrefError) return error.code;
  if (error instanceof SlugError) return error.code === "DUPLICATE_SLUG" ? error.code : "INVALID";
  if (error && typeof error === "object" && "code" in error && error.code === "P2002")
    return "DUPLICATE_DOI";
  console.error("Website publication admin operation failed");
  return "UNAVAILABLE";
});

function noStore(): void {
  setResponseHeader("Cache-Control", "private, no-store");
}

/**
 * Text search across what a reader remembers of a paper: title, venue, DOI, summary,
 * progress, and any author's name (external names and linked members in either language).
 */
function listQueryWhere(query: string): Prisma.PublicationWhereInput {
  const contains = { contains: query, mode: "insensitive" as const };
  return {
    OR: [
      { title: contains },
      { titleEn: contains },
      { venue: contains },
      { doi: contains },
      { summary: contains },
      { progress: contains },
      {
        authors: {
          some: {
            OR: [
              { externalName: contains },
              { member: { displayName: contains } },
              { member: { displayNameEn: contains } },
            ],
          },
        },
      },
    ],
  };
}

export const listAdminPublications = createServerOnlyFn(
  async (identity: Identity, input: unknown = {}) => {
    const actor = member(identity);
    const { query, status, type, showcase, mine, sort, cursor } = validated(listSchema, input);
    const filters: Prisma.PublicationWhereInput[] = [
      ...(mine || ownItemsOnly(actor) ? [authoredBy(actor.actorMemberId)] : []),
      ...(query ? [listQueryWhere(query)] : []),
      ...(cursor ? [publicationAfter(sort, cursor)] : []),
    ];
    const items = await websiteDb().publication.findMany({
      where: {
        ...(status === "all" ? {} : { status }),
        ...(type === "all" ? {} : { type }),
        ...(showcase === "all" ? {} : { showcased: showcase === "yes" }),
        ...(filters.length ? { AND: filters } : {}),
      },
      orderBy: publicationOrderBy(sort),
      take: 26,
      select: {
        id: true,
        slug: true,
        title: true,
        venue: true,
        year: true,
        type: true,
        doi: true,
        progress: true,
        status: true,
        showcased: true,
        version: true,
        updatedAt: true,
        authors: {
          orderBy: { position: "asc" },
          select: {
            externalName: true,
            member: { select: { id: true, displayName: true, avatarUpdatedAt: true } },
          },
        },
      },
    });
    const page = items.slice(0, 25).map(({ authors, ...item }) => ({
      ...item,
      updatedAt: item.updatedAt.toISOString(),
      // The full byline in order; linked members carry their id so the list can mark them.
      authors: authors.map((author) => ({
        memberId: author.member?.id ?? null,
        name: author.member?.displayName ?? author.externalName ?? "",
        hasPhoto: Boolean(author.member?.avatarUpdatedAt),
      })),
    }));
    const last = page.at(-1);
    return {
      items: page,
      viewer: { level: actor.level, memberId: actor.actorMemberId },
      nextCursor:
        items.length > 25 && last
          ? { id: last.id, updatedAt: last.updatedAt, year: last.year, title: last.title }
          : null,
    };
  },
);

export const readAdminPublication = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = member(identity);
    const { id } = validated(z.strictObject({ id: memberId }), input);
    const db = websiteDb();
    // Someone else's output reads as missing, so its existence is not disclosed.
    if (!(await canEditPublication(db, actor, id))) return null;
    const item = await db.publication.findUnique({
      where: { id },
      include: {
        authors: {
          orderBy: { position: "asc" },
          select: {
            memberId: true,
            externalName: true,
            member: { select: { displayName: true } },
          },
        },
      },
    });
    if (!item) return null;
    const history = await db.contentAudit.findMany({
      where: { kind: "publication", contentId: id },
      orderBy: { version: "desc" },
      take: 20,
      select: { action: true, version: true, actorMemberId: true, createdAt: true },
    });
    // Pending author claims: visible to whoever may edit this output (editors and its authors).
    const claims = await db.publicationAuthorClaim.findMany({
      where: { publicationId: id },
      orderBy: { createdAt: "asc" },
      select: {
        position: true,
        memberId: true,
        member: { select: { displayName: true } },
      },
    });
    const authors = item.authors.map((author) => ({
      memberId: author.memberId,
      externalName: author.externalName,
      displayName: author.member?.displayName ?? author.externalName ?? "",
    }));
    return {
      id: item.id,
      slug: item.slug,
      title: item.title,
      venue: item.venue,
      year: item.year,
      type: item.type,
      doi: item.doi,
      summary: item.summary,
      body: cleanBody(item.body),
      progress: item.progress,
      projectUrl: item.projectUrl,
      fullTextUrl: item.fullTextUrl,
      codeUrl: item.codeUrl,
      volume: item.volume,
      issue: item.issue,
      pages: item.pages,
      showcased: item.showcased,
      titleEn: item.titleEn,
      summaryEn: item.summaryEn,
      bodyEn: cleanBody(item.bodyEn),
      progressEn: item.progressEn,
      doiVerified: item.doiVerifiedAt !== null,
      status: item.status,
      version: item.version,
      authors,
      claims: claims.map((claim) => ({
        position: claim.position,
        memberId: claim.memberId,
        displayName: claim.member.displayName,
      })),
      history: history.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  },
);

export const listPublicationMembers = createServerOnlyFn(async (identity: Identity) => {
  member(identity);
  return websiteDb().member.findMany({
    orderBy: [{ displayName: "asc" }, { id: "asc" }],
    select: { id: true, displayName: true },
  });
});

export const lookupPublicationDoi = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = member(identity);
    const { doi } = validated(z.strictObject({ doi: doiSchema }), input);
    return crossrefPaper(doi, actor.actorMemberId);
  },
);

export const searchPublicationDoi = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = member(identity);
    const { title } = validated(paperSearchSchema, input);
    return searchCrossrefPapers(title, actor.actorMemberId);
  },
);

export const verifyPublicationDoi = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const owner = member(identity);
    const actor = auditActor(owner);
    const { id, version } = validated(z.strictObject(target), input);
    const db = websiteDb();
    if (!(await canEditPublication(db, owner, id))) throw new PublicationError("FORBIDDEN");
    const item = await db.publication.findUnique({
      where: { id },
      select: { doi: true, version: true, doiVerifiedAt: true },
    });
    if (!item || item.version !== version || !item.doi) throw new PublicationError("CONFLICT");
    if (item.doiVerifiedAt) return { id, version };
    await crossrefPaper(item.doi, actor.actorMemberId);
    return db.$transaction(async (tx) => {
      const changed = await tx.publication.updateMany({
        where: { id, version, doi: item.doi, doiVerifiedAt: null },
        data: { doiVerifiedAt: new Date(), version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new PublicationError("CONFLICT");
      await tx.contentAudit.create({
        data: {
          ...actor,
          kind: "publication",
          contentId: id,
          action: "verify-doi",
          version: version + 1,
        },
      });
      return { id, version: version + 1 };
    });
  },
);

async function publicationDeletionImpact(tx: Prisma.TransactionClient, id: string) {
  const row = await tx.publication.findUnique({
    where: { id },
    include: { _count: { select: { authors: true, posts: true } } },
  });
  if (!row) throw new PublicationError("CONFLICT");
  const images = await imageUseCounts(tx, { kind: "publication", id });
  const publicationHistory = await tx.contentAudit.count({
    where: { kind: "publication", contentId: id, action: { in: ["publish", "unpublish"] } },
  });
  // Stable IDs also occur in ordinary links, outside the explicit PostPublication relation.
  const incoming = await Promise.all([
    tx.post.count({ where: { body: { contains: id } } }),
    tx.customPage.count({ where: { body: { contains: id } } }),
    tx.publication.count({
      where: {
        id: { not: id },
        OR: [
          { body: { contains: id } },
          { bodyEn: { contains: id } },
          { projectUrl: { contains: id } },
        ],
      },
    }),
    tx.member.count({
      where: {
        OR: [
          { bio: { contains: id } },
          { bioEn: { contains: id } },
          { bioHtml: { contains: id } },
          { bioHtmlEn: { contains: id } },
          { websiteUrl: { contains: id } },
        ],
      },
    }),
  ]).then((counts) => counts.reduce((sum, count) => sum + count, 0));
  const counts = {
    authors: row._count.authors,
    referencingPosts: row._count.posts,
    ...images,
    incoming,
    publicationHistory,
    publishedTimestamp: row.publishedAt ? 1 : 0,
    publishedState: row.status === "PUBLISHED" ? 1 : 0,
  };
  return {
    title: row.title,
    version: row.version,
    counts,
    impactKey: createHash("sha256")
      .update(JSON.stringify({ id, version: row.version, counts }))
      .digest("hex"),
  };
}

export const readPublicationDeletion = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = member(identity);
    const { id } = validated(z.strictObject({ id: memberId }), input);
    return websiteDb().$transaction(
      async (tx) => {
        if (!(await canEditPublication(tx, actor, id))) throw new PublicationError("FORBIDDEN");
        return publicationDeletionImpact(tx, id);
      },
      { isolationLevel: "RepeatableRead" },
    );
  },
);

export const getPublicationDeletion = createServerFn({ method: "GET" })
  .validator(z.strictObject({ id: memberId }))
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        ok: true as const,
        impact: await readPublicationDeletion(await currentIdentity(), data),
      };
    } catch (error) {
      return { ok: false as const, error: publicationFailure(error) };
    }
  });

/** Published, taken down or showcased: the output's member authors hear of it. */
async function notifyPublication(
  tx: Prisma.TransactionClient,
  id: string,
  change: "publish" | "unpublish" | "showcase",
  version: number,
  actorId: string,
) {
  const subject = { type: "publication" as const, id };
  const [row, authors] = await Promise.all([
    tx.publication.findUniqueOrThrow({ where: { id }, select: { title: true } }),
    memberAuthorIds(tx, subject),
  ]);
  await notifyCollaborators(tx, {
    subject,
    data: { title: row.title, kind: "publication" },
    actorId,
    change,
    before: authors,
    after: authors,
    version,
  });
}

export const applyPublicationChange = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const owner = member(identity);
    const actor = auditActor(owner);
    const change = validated(changeSchema, input);
    // Choosing the lab's public selection is an editorial decision.
    if (change.action === "showcase") requireEditor(identity, (code) => new PublicationError(code));
    if (change.action === "update" && !keepsSelfAsAuthor(owner, change.authors))
      throw new PublicationError("AUTHOR_REQUIRED");
    try {
      return await websiteDb().$transaction(
        async (tx) => {
          // Ownership follows the stored authors, never the ones submitted with the change.
          if (change.action !== "create" && !(await canEditPublication(tx, owner, change.id)))
            throw new PublicationError("FORBIDDEN");
          if (change.action === "delete") {
            await tx.$queryRaw`SELECT id FROM "Publication" WHERE id = ${change.id} FOR UPDATE`;
            const impact = await publicationDeletionImpact(tx, change.id);
            if (impact.version !== change.version || impact.impactKey !== change.impactKey)
              throw new PublicationError("CONFLICT");
            const result = await tx.publication.deleteMany({
              where: {
                id: change.id,
                version: change.version,
              },
            });
            if (result.count !== 1) throw new PublicationError("CONFLICT");
            await releaseImageUses(tx, { kind: "publication", id: change.id });
            await tx.contentAudit.create({
              data: {
                ...actor,
                kind: "publication",
                contentId: change.id,
                action: "delete",
                version: change.version + 1,
              },
            });
            return { id: change.id, version: change.version + 1 };
          }
          if (change.action === "create" || change.action === "update") {
            const known = await placeableImages(
              tx,
              owner,
              change.action === "update" ? { kind: "publication", id: change.id } : null,
              [change.body, change.bodyEn],
            );
            const details = {
              summary: change.summary || null,
              body: cleanBody(change.body, { known }),
              progress: change.progress || null,
              projectUrl: change.projectUrl,
              fullTextUrl: change.fullTextUrl,
              codeUrl: change.codeUrl,
              volume: change.volume || null,
              issue: change.issue || null,
              pages: change.pages?.replace(/\s*[-–—]+\s*/g, "–") || null,
              titleEn: change.titleEn || null,
              summaryEn: change.summaryEn || null,
              bodyEn: cleanBody(change.bodyEn, { known }),
              progressEn: change.progressEn || null,
            };
            const submitted =
              change.action === "create" ? withSelfAsAuthor(owner, change.authors) : change.authors;
            const memberIds = submitted.flatMap((author) =>
              author.memberId ? [author.memberId] : [],
            );
            if (new Set(memberIds).size !== memberIds.length) throw new PublicationError("INVALID");
            if ((await tx.member.count({ where: { id: { in: memberIds } } })) !== memberIds.length)
              throw new PublicationError("INVALID");
            const authors = submitted.map((author, index) => ({
              position: index + 1,
              memberId: author.memberId,
              externalName: author.externalName,
            }));
            if (change.action === "create") {
              const id = newId();
              const slug = await freeSlug(
                tx,
                "publication",
                publicationSlugBase({ ...change, titleEn: details.titleEn }, id),
              );
              const row = await tx.publication.create({
                data: {
                  id,
                  slug,
                  ...details,
                  title: change.title,
                  venue: change.venue,
                  year: change.year,
                  type: change.type,
                  doi: change.doi,
                  authors: { create: authors },
                },
                select: { id: true },
              });
              await syncImageUses(tx, { kind: "publication", id: row.id }, [
                details.body,
                details.bodyEn,
              ]);
              await tx.contentAudit.create({
                data: {
                  ...actor,
                  kind: "publication",
                  contentId: row.id,
                  action: "create",
                  version: 1,
                },
              });
              await notifyCollaborators(tx, {
                subject: { type: "publication", id: row.id },
                data: { title: change.title, kind: "publication" },
                actorId: actor.actorMemberId,
                change: "create",
                before: [],
                after: [...new Set(memberIds)],
                version: 1,
              });
              return { id: row.id, version: 1 };
            }
            const current = await tx.publication.findUnique({
              where: { id: change.id },
              select: { slug: true },
            });
            if (change.slug !== undefined && current && change.slug !== current.slug) {
              if (ownItemsOnly(owner)) throw new PublicationError("FORBIDDEN");
              await changeSlug(tx, "publication", change.id, current.slug, change.slug);
            }
            const result = await tx.publication.updateMany({
              where: { id: change.id, version: change.version, status: "DRAFT" },
              data: {
                ...details,
                title: change.title,
                venue: change.venue,
                year: change.year,
                type: change.type,
                doi: change.doi,
                doiVerifiedAt: null,
                version: { increment: 1 },
              },
            });
            if (result.count !== 1) throw new PublicationError("CONFLICT");
            await syncImageUses(tx, { kind: "publication", id: change.id }, [
              details.body,
              details.bodyEn,
            ]);
            const subject = { type: "publication" as const, id: change.id };
            const authorsBefore = await memberAuthorIds(tx, subject);
            await tx.publicationAuthor.deleteMany({ where: { publicationId: change.id } });
            await tx.publicationAuthor.createMany({
              data: authors.map((author) => ({ ...author, publicationId: change.id })),
            });
            await tx.contentAudit.create({
              data: {
                ...actor,
                kind: "publication",
                contentId: change.id,
                action: "update",
                version: change.version + 1,
              },
            });
            await notifyCollaborators(tx, {
              subject,
              data: { title: change.title, kind: "publication" },
              actorId: actor.actorMemberId,
              change: "update",
              before: authorsBefore,
              after: [...new Set(memberIds)],
              version: change.version + 1,
            });
            return { id: change.id, version: change.version + 1 };
          }
          if (change.action === "showcase") {
            const result = await tx.publication.updateMany({
              where: { id: change.id, version: change.version },
              data: { showcased: change.showcased, version: { increment: 1 } },
            });
            if (result.count !== 1) throw new PublicationError("CONFLICT");
            await tx.contentAudit.create({
              data: {
                ...actor,
                kind: "publication",
                contentId: change.id,
                action: change.showcased ? "showcase" : "unshowcase",
                version: change.version + 1,
              },
            });
            if (change.showcased)
              await notifyPublication(
                tx,
                change.id,
                "showcase",
                change.version + 1,
                actor.actorMemberId,
              );
            return { id: change.id, version: change.version + 1 };
          }
          if (change.action === "publish") {
            const stored = await tx.publication.findUnique({
              where: { id: change.id },
              select: { body: true, bodyEn: true },
            });
            const missing = (["body", "bodyEn"] as const).flatMap((field) =>
              imagesMissingAlt(stored?.[field] ?? "").map((image) => ({ field, ...image })),
            );
            if (missing.length) throw new PublicationError("ALT_REQUIRED", missing);
          }
          const result = await tx.publication.updateMany({
            where: {
              id: change.id,
              version: change.version,
              status: change.action === "publish" ? "DRAFT" : "PUBLISHED",
              ...(change.action === "publish"
                ? {
                    OR: [
                      { type: { in: ["RESEARCH", "RESEARCH_UPDATE", "PROJECT"] } },
                      {
                        type: { in: ["JOURNAL_ARTICLE", "CONFERENCE_PAPER"] },
                        venue: { not: "" },
                        authors: { some: {} },
                      },
                    ],
                  }
                : {}),
            },
            data: {
              status: change.action === "publish" ? "PUBLISHED" : "DRAFT",
              publishedAt: change.action === "publish" ? new Date() : null,
              version: { increment: 1 },
            },
          });
          if (result.count !== 1) throw new PublicationError("CONFLICT");
          await tx.contentAudit.create({
            data: {
              ...actor,
              kind: "publication",
              contentId: change.id,
              action: change.action,
              version: change.version + 1,
            },
          });
          await notifyPublication(
            tx,
            change.id,
            change.action,
            change.version + 1,
            actor.actorMemberId,
          );
          return { id: change.id, version: change.version + 1 };
        },
        { isolationLevel: change.action === "delete" ? "Serializable" : "ReadCommitted" },
      );
    } catch (error) {
      if (change.action === "delete" && isWriteConflict(error))
        throw new PublicationError("CONFLICT");
      if (error instanceof PublicationError) throw error;
      throw new PublicationError(publicationFailure(error));
    }
  },
);

export const getAdminPublications = createServerFn({ method: "GET" })
  .validator(listSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        state: "ready" as const,
        ...(await listAdminPublications(await currentIdentity(), data)),
      };
    } catch (error) {
      return { state: publicationFailure(error), items: [], nextCursor: null };
    }
  });

export const getAdminPublication = createServerFn({ method: "GET" })
  .validator(z.strictObject({ id: memberId }))
  .handler(async ({ data }) => {
    noStore();
    try {
      const item = await readAdminPublication(await currentIdentity(), data);
      return item ? { state: "ready" as const, item } : { state: "not-found" as const };
    } catch (error) {
      return { state: publicationFailure(error) };
    }
  });

export const getPublicationMembers = createServerFn({ method: "GET" }).handler(async () => {
  noStore();
  try {
    return {
      state: "ready" as const,
      members: await listPublicationMembers(await currentIdentity()),
    };
  } catch (error) {
    return { state: publicationFailure(error), members: [] };
  }
});

export const changePublication = createServerFn({ method: "POST" })
  .validator(changeSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        ok: true as const,
        item: await applyPublicationChange(await currentIdentity(), data),
      };
    } catch (error) {
      return {
        ok: false as const,
        error: publicationFailure(error),
        ...(error instanceof PublicationError && error.missingAlt
          ? { missingAlt: error.missingAlt }
          : {}),
      };
    }
  });

/** Body previews run the sanitiser, so each member gets a steady, small number of them. */
const publicationPreviews = new FixedWindowLimiter(300, 60_000);

export const renderPublicationPreview = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const actor = member(identity);
    if (publicationPreviews.take(actor.actorMemberId)) throw new PublicationError("RATE_LIMIT");
    const { body } = validated(z.strictObject({ body: bodySchema }), input);
    const known = await placeableImages(websiteDb(), actor, null, [body]);
    return cleanBody(body, { known }) ?? "";
  },
);

export const previewPublicationBody = createServerFn({ method: "POST" })
  .middleware([readOnlyRequest])
  .validator(z.strictObject({ body: bodySchema }))
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        ok: true as const,
        html: await renderPublicationPreview(await currentIdentity(), data),
      };
    } catch (error) {
      return { ok: false as const, error: publicationFailure(error) };
    }
  });

export const getDoiMetadata = createServerFn({ method: "GET" })
  .validator(z.strictObject({ doi: doiSchema }))
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        state: "ready" as const,
        paper: await lookupPublicationDoi(await currentIdentity(), data),
      };
    } catch (error) {
      return { state: publicationFailure(error) };
    }
  });

export const findDoiByTitle = createServerFn({ method: "GET" })
  .validator(paperSearchSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        state: "ready" as const,
        papers: await searchPublicationDoi(await currentIdentity(), data),
      };
    } catch (error) {
      return { state: publicationFailure(error) };
    }
  });

export const confirmPublicationDoi = createServerFn({ method: "POST" })
  .validator(z.strictObject(target))
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, item: await verifyPublicationDoi(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: publicationFailure(error) };
    }
  });
