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
          type: true,
          year: true,
          venue: true,
          summary: true,
          body: true,
          projectUrl: true,
          progress: true,
          authors: {
            orderBy: { position: "asc" },
            select: { externalName: true, member: { select: { displayName: true } } },
          },
          posts: {
            where: { post: { status: ContentStatus.PUBLISHED } },
            select: { post: { select: { kind: true, slug: true, title: true, locale: true } } },
          },
        },
      });
      return {
        state: "ready" as const,
        items: rows.map((row) => ({
          id: row.id,
          doi: row.doi,
          doiVerified: row.doiVerifiedAt !== null,
          title: row.title,
          type: row.type,
          year: row.year,
          venue: row.venue,
          summary: row.summary,
          body: row.body ? sanitizeRichHtml(row.body).html : null,
          projectUrl: row.projectUrl,
          progress: row.progress,
          authors: row.authors.map(
            (author) => author.member?.displayName ?? author.externalName ?? "",
          ),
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
        })),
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

export const getMembers = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const items = await websiteDb().member.findMany({
      where: { isListed: true },
      orderBy: { displayName: "asc" },
      select: { id: true, displayName: true, title: true, bio: true },
    });
    return { state: "ready" as const, items };
  } catch {
    console.error("Website members database read failed");
    return { state: "unavailable" as const, items: [] };
  }
});

export const readPublicMember = createServerOnlyFn(
  async (id: string, locale: "zh" | "en" = "zh") => {
    memberIdSchema.parse(id);
    const db = websiteDb();
    const member = await db.member.findFirst({
      where: { id, isListed: true },
      select: {
        id: true,
        displayName: true,
        title: true,
        bio: true,
        bioHtml: true,
        publicEmail: true,
        secondaryEmail: true,
        websiteUrl: true,
        researchInterests: true,
        office: true,
      },
    });
    if (!member) return null;
    const { publications, posts } = await memberWorks(id);
    let canonicalUrl: string | null = null;
    try {
      canonicalUrl = `${publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN)}/${locale}/members/${encodeURIComponent(id)}`;
    } catch {
      // Local previews still render without a configured public origin.
    }
    return {
      ...member,
      bioHtml: member.bioHtml ? sanitizeRichHtml(member.bioHtml).html : null,
      publications,
      posts,
      canonicalUrl,
    };
  },
);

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
