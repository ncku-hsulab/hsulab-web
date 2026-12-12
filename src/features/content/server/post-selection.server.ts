import { Prisma, type Post, type PostKind } from "@/generated/prisma/client.js";
import type { SiteLocale } from "@/lib/i18n/locales";
import { websiteDb } from "@/server/db.server";

type Filters = {
  kind: PostKind;
  locale: SiteLocale;
  q: string;
  category?: string;
  series?: string;
  tag?: string;
  includeSummary?: boolean;
};

function pattern(text: string) {
  return "%" + text.replace(/[\\%_]/g, "\\$&") + "%";
}

// Filter translations before choosing one per story. Both list and search paginate stories.
function matchingPosts({ kind, locale, q, category, series, tag, includeSummary }: Filters) {
  const like = pattern(q);
  return Prisma.sql`
    SELECT DISTINCT ON (p.slug) p.id, p.slug, p."publishedAt", p."seriesPosition"
    FROM "Post" p
    WHERE p.status = 'PUBLISHED' AND p.kind = ${kind}::"PostKind"
    ${category ? Prisma.sql`AND p."categoryId" = (SELECT id FROM "PostCategory" WHERE slug = ${category})` : Prisma.empty}
    ${series ? Prisma.sql`AND p."seriesId" = (SELECT id FROM "PostSeries" WHERE slug = ${series})` : Prisma.empty}
    ${tag ? Prisma.sql`AND EXISTS (SELECT 1 FROM "PostTag" t WHERE t."postId" = p.id AND lower(t.tag) = lower(${tag}))` : Prisma.empty}
    ${
      q
        ? Prisma.sql`AND (p.title ILIKE ${like} OR p.body ILIKE ${like}
      ${includeSummary ? Prisma.sql`OR p.summary ILIKE ${like}` : Prisma.empty})`
        : Prisma.empty
    }
    ORDER BY p.slug, (p.locale = ${locale === "en" ? "EN" : "ZH"}::"Locale") DESC
  `;
}

export function searchPosts(filters: Filters, skip: number, take: number) {
  return websiteDb().$queryRaw<Pick<Post, "id" | "slug" | "title" | "publishedAt" | "locale">[]>`
    SELECT p.id, p.slug, p.title, p."publishedAt", p.locale::text AS locale
    FROM (SELECT id FROM (${matchingPosts(filters)}) matches
      ORDER BY "publishedAt" DESC, id DESC LIMIT ${take} OFFSET ${skip}) results
    JOIN "Post" p ON p.id = results.id
    ORDER BY p."publishedAt" DESC, p.id DESC
  `;
}

export async function postPage(
  tx: Prisma.TransactionClient,
  filters: Filters,
  skip: number,
  take: number,
) {
  const order = filters.series
    ? Prisma.sql`"seriesPosition" ASC NULLS LAST, "publishedAt" ASC, id ASC`
    : Prisma.sql`"publishedAt" DESC, id DESC`;
  // Count even when an out-of-range page has no rows. No body or author joins before LIMIT.
  const [page] = await tx.$queryRaw<{ total: number; ids: string[] }[]>`
    WITH matches AS (${matchingPosts({ ...filters, includeSummary: true })})
    SELECT count(*)::int AS total,
      ARRAY(SELECT id FROM matches ORDER BY ${order} LIMIT ${take} OFFSET ${skip}) AS ids
    FROM matches
  `;
  return page!;
}
