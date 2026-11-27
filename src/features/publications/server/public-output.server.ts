import type { Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { ContentStatus } from "@/generated/prisma/enums.js";
import { sanitizeRichHtml } from "@/features/rich-text/server/rich-content.server";
import { resolvePublicSlug } from "@/server/public-slugs.server";

export type Locale = "zh" | "en";
const pick = (locale: Locale, zh: string, en: string | null | undefined) =>
  locale === "en" && en ? en : zh;
const pickOptional = (locale: Locale, zh: string | null, en: string | null) =>
  locale === "en" && en ? en : zh;

/**
 * One bibliography and one detail shape for every public page: the outputs selection,
 * member pages and the standalone output page all read the same record.
 */
export const publicOutputSelect = {
  id: true,
  slug: true,
  doi: true,
  doiVerifiedAt: true,
  title: true,
  titleEn: true,
  type: true,
  year: true,
  venue: true,
  pages: true,
  summary: true,
  summaryEn: true,
  body: true,
  bodyEn: true,
  projectUrl: true,
  fullTextUrl: true,
  codeUrl: true,
  progress: true,
  progressEn: true,
  showcased: true,
  authors: {
    orderBy: { position: "asc" as const },
    select: {
      externalName: true,
      member: {
        select: { id: true, slug: true, displayName: true, displayNameEn: true, isListed: true },
      },
    },
  },
  posts: {
    where: { post: { status: ContentStatus.PUBLISHED } },
    select: { post: { select: { kind: true, slug: true, title: true, locale: true } } },
  },
} satisfies Prisma.PublicationSelect;

type Row = Prisma.PublicationGetPayload<{ select: typeof publicOutputSelect }>;

/** Author in the page language; lab members are marked, listed ones link to their page. */
function publicAuthor(locale: Locale, author: Row["authors"][number]) {
  return {
    name: author.member
      ? pick(locale, author.member.displayName, author.member.displayNameEn)
      : (author.externalName ?? ""),
    memberId: author.member?.isListed ? author.member.id : null,
    // The public profile address; only listed members have one.
    memberSlug: author.member?.isListed ? author.member.slug : null,
    labMember: Boolean(author.member),
    // As a paper prints it, for citation tags: a member's English name when recorded.
    citationName: author.member
      ? author.member.displayNameEn || author.member.displayName
      : (author.externalName ?? ""),
  };
}

export function publicOutput(locale: Locale, row: Row) {
  const wanted = locale === "en" ? "EN" : "ZH";
  const body = pickOptional(locale, row.body, row.bodyEn);
  return {
    id: row.id,
    slug: row.slug,
    doi: row.doi,
    doiVerified: row.doiVerifiedAt !== null,
    title: pick(locale, row.title, row.titleEn),
    // The title as published (the English one may be a translation), for citation tags.
    originalTitle: row.title,
    type: row.type,
    year: row.year,
    venue: row.venue,
    pages: row.pages,
    summary: pickOptional(locale, row.summary, row.summaryEn),
    body: body ? sanitizeRichHtml(body).html : null,
    projectUrl: row.projectUrl,
    fullTextUrl: row.fullTextUrl,
    codeUrl: row.codeUrl,
    progress: pickOptional(locale, row.progress, row.progressEn),
    showcased: row.showcased,
    authors: row.authors.map((author) => publicAuthor(locale, author)),
    // One link per story, in the page language when that version exists.
    posts: [
      ...new Map(
        [...row.posts]
          .sort((a, b) => Number(a.post.locale === wanted) - Number(b.post.locale === wanted))
          .map(({ post }) => [
            `${post.kind}:${post.slug}`,
            {
              kind: post.kind === "NEWS" ? ("news" as const) : ("blog" as const),
              slug: post.slug,
              title: post.title,
            },
          ]),
      ).values(),
    ],
  };
}

export type PublicOutput = ReturnType<typeof publicOutput>;

/** The lab's selection: published outputs an administrator chose to showcase. */
export async function listShowcasedOutputs(locale: Locale) {
  const rows = await websiteDb().publication.findMany({
    where: { status: ContentStatus.PUBLISHED, showcased: true },
    orderBy: [{ year: "desc" }, { title: "asc" }],
    select: publicOutputSelect,
  });
  return rows.map((row) => publicOutput(locale, row));
}

/**
 * Any published output, showcased or not, by public address (slug; an earlier slug or the
 * id set `redirect`); drafts stay unreadable.
 */
export async function findPublicOutput(address: string, locale: Locale) {
  const db = websiteDb();
  const found = await resolvePublicSlug(db, "publication", address);
  if (!found) return null;
  const row = await db.publication.findFirst({
    where: { id: found.id, status: ContentStatus.PUBLISHED },
    select: publicOutputSelect,
  });
  return row ? { ...publicOutput(locale, row), redirect: found.redirect } : null;
}
