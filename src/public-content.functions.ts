import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { ContentStatus } from "./generated/prisma/enums.js";
import { websiteDb } from "./db.server";
import { publicSiteOrigin } from "./sitemap.server";
import { sanitizeRichHtml } from "./rich-content.server";
import { memberWorks } from "./member-admin.functions";
import { readLatestNews } from "./public-posts.functions";

const memberIdSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

type Locale = "zh" | "en";
const pick = (locale: Locale, zh: string, en: string | null | undefined) =>
  locale === "en" && en ? en : zh;
const pickOptional = (locale: Locale, zh: string | null, en: string | null) =>
  locale === "en" && en ? en : zh;

/** Public photo address; only set for photos that exist (the media route checks visibility). */
export function memberPhotoUrl(
  memberId: string,
  kind: "avatar" | "portrait",
  updatedAt: Date | null,
) {
  return updatedAt ? `/media/members/${encodeURIComponent(memberId)}/${kind}` : null;
}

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

export const getNews = createServerFn({ method: "GET" })
  .validator(z.object({ locale: z.enum(["zh", "en"]).catch("zh") }).catch({ locale: "zh" }))
  .handler(async ({ data }) => {
    try {
      return { state: "ready" as const, items: await readLatestNews(data.locale) };
    } catch {
      console.error("Website news database read failed");
      return { state: "unavailable" as const, items: [] };
    }
  });

export const getMembers = createServerFn({ method: "GET" })
  .validator(z.object({ locale: z.enum(["zh", "en"]).catch("zh") }).catch({ locale: "zh" }))
  .handler(async ({ data: { locale } }) => {
    try {
      const rows = await websiteDb().member.findMany({
        where: { isListed: true },
        orderBy: { displayName: "asc" },
        select: {
          id: true,
          displayName: true,
          displayNameEn: true,
          title: true,
          titleEn: true,
          bio: true,
          bioEn: true,
          avatarUpdatedAt: true,
        },
      });
      return {
        state: "ready" as const,
        items: rows.map((row) => ({
          id: row.id,
          avatarUrl: memberPhotoUrl(row.id, "avatar", row.avatarUpdatedAt),
          displayName: pick(locale, row.displayName, row.displayNameEn),
          title: pickOptional(locale, row.title, row.titleEn),
          bio: pickOptional(locale, row.bio, row.bioEn),
        })),
      };
    } catch {
      console.error("Website members database read failed");
      return { state: "unavailable" as const, items: [] };
    }
  });

export const readPublicMember = createServerOnlyFn(async (id: string, locale: Locale = "zh") => {
  memberIdSchema.parse(id);
  const db = websiteDb();
  const member = await db.member.findFirst({
    where: { id, isListed: true },
    select: {
      id: true,
      displayName: true,
      displayNameEn: true,
      title: true,
      titleEn: true,
      bio: true,
      bioEn: true,
      bioHtml: true,
      bioHtmlEn: true,
      publicEmail: true,
      secondaryEmail: true,
      websiteUrl: true,
      researchInterests: true,
      researchInterestsEn: true,
      office: true,
      officeEn: true,
      avatarUpdatedAt: true,
      portraitUpdatedAt: true,
    },
  });
  if (!member) return null;
  const { publications, posts } = await memberWorks(id, locale);
  let canonicalUrl: string | null = null;
  try {
    canonicalUrl = `${publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN)}/${locale}/members/${encodeURIComponent(id)}`;
  } catch {
    // Local previews still render without a configured public origin.
  }
  const englishBio = locale === "en" && Boolean(member.bioHtmlEn || member.bioEn);
  const bioHtml = englishBio ? member.bioHtmlEn : member.bioHtml;
  return {
    id: member.id,
    displayName: pick(locale, member.displayName, member.displayNameEn),
    title: pickOptional(locale, member.title, member.titleEn),
    bio: englishBio ? member.bioEn : member.bio,
    bioHtml: bioHtml ? sanitizeRichHtml(bioHtml).html : null,
    // Language the biography is actually written in, for `lang` and a fallback note.
    bioLocale: (englishBio ? "en" : "zh") as Locale,
    publicEmail: member.publicEmail,
    secondaryEmail: member.secondaryEmail,
    websiteUrl: member.websiteUrl,
    researchInterests: pickOptional(locale, member.researchInterests, member.researchInterestsEn),
    office: pickOptional(locale, member.office, member.officeEn),
    avatarUrl: memberPhotoUrl(member.id, "avatar", member.avatarUpdatedAt),
    portraitUrl: memberPhotoUrl(member.id, "portrait", member.portraitUpdatedAt),
    publications,
    posts,
    canonicalUrl,
  };
});

export const getPublicMember = createServerFn({ method: "GET" })
  .validator(z.object({ id: memberIdSchema, locale: z.enum(["zh", "en"]).catch("zh") }))
  .handler(async ({ data }) => {
    try {
      const member = await readPublicMember(data.id, data.locale);
      return member ? { state: "ready" as const, member } : { state: "not-found" as const };
    } catch {
      console.error("Website public member database read failed");
      return { state: "unavailable" as const };
    }
  });
