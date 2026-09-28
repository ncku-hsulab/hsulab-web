import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ContentStatus } from "@/generated/prisma/enums.js";
import { websiteDb } from "@/shared/server/db.server";
import { sanitizeRichHtml } from "@/features/rich-text/rich-content.server";

type Locale = "zh" | "en";
const pick = (locale: Locale, zh: string, en: string | null | undefined) =>
  locale === "en" && en ? en : zh;
const pickOptional = (locale: Locale, zh: string | null, en: string | null) =>
  locale === "en" && en ? en : zh;

const authorSelect = {
  orderBy: { position: "asc" as const },
  select: {
    externalName: true,
    member: { select: { id: true, displayName: true, displayNameEn: true, isListed: true } },
  },
};

/** Author in the page language; lab members are marked, listed ones link to their page. */
function publicAuthor(
  locale: Locale,
  author: {
    externalName: string | null;
    member: {
      id: string;
      displayName: string;
      displayNameEn: string | null;
      isListed: boolean;
    } | null;
  },
) {
  return {
    name: author.member
      ? pick(locale, author.member.displayName, author.member.displayNameEn)
      : (author.externalName ?? ""),
    memberId: author.member?.isListed ? author.member.id : null,
    labMember: Boolean(author.member),
  };
}

export const getPublications = createServerFn({ method: "GET" })
  .validator(z.object({ locale: z.enum(["zh", "en"]).catch("zh") }).catch({ locale: "zh" }))
  .handler(async ({ data: { locale } }) => {
    const wanted = locale === "en" ? "EN" : "ZH";
    try {
      const rows = await websiteDb().publication.findMany({
        where: { status: ContentStatus.PUBLISHED },
        orderBy: [{ year: "desc" }, { title: "asc" }],
        select: {
          id: true,
          doi: true,
          doiVerifiedAt: true,
          title: true,
          titleEn: true,
          type: true,
          year: true,
          venue: true,
          summary: true,
          summaryEn: true,
          body: true,
          bodyEn: true,
          projectUrl: true,
          progress: true,
          progressEn: true,
          authors: authorSelect,
          posts: {
            where: { post: { status: ContentStatus.PUBLISHED } },
            select: { post: { select: { kind: true, slug: true, title: true, locale: true } } },
          },
        },
      });
      return {
        state: "ready" as const,
        items: rows.map((row) => {
          const body = pickOptional(locale, row.body, row.bodyEn);
          return {
            id: row.id,
            doi: row.doi,
            doiVerified: row.doiVerifiedAt !== null,
            title: pick(locale, row.title, row.titleEn),
            type: row.type,
            year: row.year,
            venue: row.venue,
            summary: pickOptional(locale, row.summary, row.summaryEn),
            body: body ? sanitizeRichHtml(body).html : null,
            projectUrl: row.projectUrl,
            progress: pickOptional(locale, row.progress, row.progressEn),
            authors: row.authors.map((author) => publicAuthor(locale, author)),
            // One link per story, in the page language when that version exists.
            posts: [
              ...new Map(
                [...row.posts]
                  .sort(
                    (a, b) => Number(a.post.locale === wanted) - Number(b.post.locale === wanted),
                  )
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
        }),
      };
    } catch {
      console.error("Website publications database read failed");
      return { state: "unavailable" as const, items: [] };
    }
  });
