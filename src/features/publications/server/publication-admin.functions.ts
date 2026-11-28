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
  requireMember,
  withSelfAsAuthor,
  type Actor,
} from "@/features/auth/server/permissions.server";
import { sanitizeRichHtml } from "@/features/rich-text/server/rich-content.server";
import {
  defaultPublicationSort,
  publicationAfter,
  publicationOrderBy,
  publicationSorts,
} from "@/features/publications/lib/publication-list-params";

const publicationType = z.enum([
  "JOURNAL_ARTICLE",
  "CONFERENCE_PAPER",
  "RESEARCH",
  "RESEARCH_UPDATE",
  "PROJECT",
]);
const paperTypes = ["JOURNAL_ARTICLE", "CONFERENCE_PAPER"];
const projectUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => {
    const url = URL.parse(value);
    return (
      url !== null && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
    );
  });
const bodySchema = z.string().trim().max(80_000).nullable().default(null);

function cleanBody(body: string | null): string | null {
  if (!body || body === "<p></p>") return null;
  try {
    return sanitizeRichHtml(body).html;
  } catch {
    throw new PublicationError("INVALID");
  }
}

const memberId = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
const authorSchema = z
  .strictObject({
    memberId: memberId.nullable(),
    externalName: z.string().trim().min(1).max(180).nullable(),
  })
  .refine((author) => Boolean(author.memberId) !== Boolean(author.externalName));
const doiSchema = z
  .string()
  .trim()
  .max(255)
  .regex(/^10\.\d{4,9}\/\S+$/i)
  .transform((value) => value.toLowerCase());
/** Volume, issue or page range as printed: "65", "5", "4434–4454", "e77868". */
const bibliographic = z
  .string()
  .trim()
  .max(40)
  .regex(/^[0-9A-Za-z\s.,:–—-]*$/)
  .nullable()
  .default(null);
const fields = {
  title: z.string().trim().min(1).max(300),
  venue: z.string().trim().max(300),
  year: z.number().int().min(1800).max(2100),
  type: publicationType,
  doi: doiSchema.nullable(),
  authors: z.array(authorSchema).max(100),
  summary: z.string().trim().max(2000).nullable().default(null),
  body: bodySchema,
  progress: z
    .string()
    .trim()
    .max(200)
    // Reject HTML and control characters in this plain-text property.
    // eslint-disable-next-line no-control-regex
    .regex(/^[^<>\u0000-\u001f\u007f]*$/)
    .nullable()
    .default(null),
  projectUrl: projectUrl.nullable().default(null),
  fullTextUrl: projectUrl.nullable().default(null),
  codeUrl: projectUrl.nullable().default(null),
  volume: bibliographic,
  issue: bibliographic,
  pages: bibliographic,
  // Optional English versions; the original is shown when empty.
  titleEn: z.string().trim().max(300).nullable().default(null),
  summaryEn: z.string().trim().max(2000).nullable().default(null),
  bodyEn: bodySchema,
  progressEn: z
    .string()
    .trim()
    .max(200)
    // eslint-disable-next-line no-control-regex
    .regex(/^[^<>\u0000-\u001f\u007f]*$/)
    .nullable()
    .default(null),
};
const target = {
  id: memberId,
  version: z.number().int().min(1).max(2_147_483_646),
};
const changeSchema = z
  .discriminatedUnion("action", [
    z.strictObject({ action: z.literal("create"), ...fields }),
    z.strictObject({
      action: z.literal("update"),
      ...target,
      ...fields,
      // The public address; editors only, checked by changeSlug.
      slug: z.string().trim().toLowerCase().max(80).optional(),
    }),
    z.strictObject({ action: z.literal("publish"), ...target }),
    z.strictObject({ action: z.literal("unpublish"), ...target }),
    // Whether a published output joins the lab's selection; independent of publishing.
    z.strictObject({ action: z.literal("showcase"), ...target, showcased: z.boolean() }),
    z.strictObject({
      action: z.literal("delete"),
      ...target,
      impactKey: z.string().regex(/^[a-f0-9]{64}$/),
    }),
  ])
  .refine(
    (change) =>
      !(change.action === "create" || change.action === "update") ||
      !paperTypes.includes(change.type) ||
      Boolean(change.venue && change.authors.length),
  );
const listSchema = z.strictObject({
  query: z.string().trim().max(100).default(""),
  status: z.enum(["all", "DRAFT", "PUBLISHED"]).default("all"),
  type: publicationType.or(z.literal("all")).default("all"),
  showcase: z.enum(["all", "yes", "no"]).default("all"),
  // Outputs the caller authors; always applied for members.
  mine: z.boolean().default(false),
  sort: z.enum(publicationSorts).default(defaultPublicationSort),
  // The last row's sort keys; every sort pages by its own keyset (see publicationAfter).
  cursor: z
    .strictObject({
      id: memberId,
      updatedAt: z.iso.datetime(),
      year: z.number().int().min(1800).max(2100),
      title: z.string().max(300),
    })
    .nullable()
    .default(null),
});

type Identity = Awaited<ReturnType<typeof currentIdentity>>;
type Code =
  | "FORBIDDEN"
  | "INVALID"
  | "CONFLICT"
  | "DUPLICATE_DOI"
  | "DUPLICATE_SLUG"
  | "NOT_FOUND"
  | "AUTHOR_REQUIRED"
  | "RATE_LIMIT"
  | "UNSUPPORTED"
  | "UNAVAILABLE";

export class PublicationError extends Error {
  constructor(public readonly code: Code) {
    super(code);
  }
}

/** Any member works on outputs; members are limited to the ones they author. */
const member = (identity: Identity): Actor =>
  requireMember(identity, (code) => new PublicationError(code));

function validated<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new PublicationError("INVALID");
  return result.data;
}

function failure(error: unknown): Code {
  if (error instanceof PublicationError) return error.code;
  if (error instanceof CrossrefError) return error.code;
  if (error instanceof SlugError) return error.code === "DUPLICATE_SLUG" ? error.code : "INVALID";
  if (error && typeof error === "object" && "code" in error && error.code === "P2002")
    return "DUPLICATE_DOI";
  console.error("Website publication admin operation failed");
  return "UNAVAILABLE";
}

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
    member(identity);
    const { doi } = validated(z.strictObject({ doi: doiSchema }), input);
    return crossrefPaper(doi);
  },
);

const paperSearchSchema = z.strictObject({ title: z.string().trim().min(4).max(300) });

export const searchPublicationDoi = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    member(identity);
    const { title } = validated(paperSearchSchema, input);
    return searchCrossrefPapers(title);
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
    await crossrefPaper(item.doi);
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
      return { ok: false as const, error: failure(error) };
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
            const details = {
              summary: change.summary || null,
              body: cleanBody(change.body),
              progress: change.progress || null,
              projectUrl: change.projectUrl,
              fullTextUrl: change.fullTextUrl,
              codeUrl: change.codeUrl,
              volume: change.volume || null,
              issue: change.issue || null,
              pages: change.pages?.replace(/\s*[-–—]+\s*/g, "–") || null,
              titleEn: change.titleEn || null,
              summaryEn: change.summaryEn || null,
              bodyEn: cleanBody(change.bodyEn),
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
      throw new PublicationError(failure(error));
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
      return { state: failure(error), items: [], nextCursor: null };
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
      return { state: failure(error) };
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
    return { state: failure(error), members: [] };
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
      return { ok: false as const, error: failure(error) };
    }
  });

export const renderPublicationPreview = createServerOnlyFn((identity: Identity, input: unknown) => {
  member(identity);
  const { body } = validated(z.strictObject({ body: bodySchema }), input);
  return cleanBody(body) ?? "";
});

export const previewPublicationBody = createServerFn({ method: "POST" })
  .middleware([readOnlyRequest])
  .validator(z.strictObject({ body: bodySchema }))
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, html: renderPublicationPreview(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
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
      return { state: failure(error) };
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
      return { state: failure(error) };
    }
  });

export const confirmPublicationDoi = createServerFn({ method: "POST" })
  .validator(z.strictObject(target))
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, item: await verifyPublicationDoi(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });
