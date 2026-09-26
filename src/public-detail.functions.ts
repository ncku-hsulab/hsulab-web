import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity } from "./identity.server";
import { z } from "zod";
import { websiteDb } from "./db.server";
import { ContentStatus } from "./generated/prisma/enums.js";
import { sanitizeRichHtml } from "./rich-content.server";
import { publicSiteOrigin } from "./sitemap.server";

const detailInput = z.object({
  kind: z.enum(["blog", "news", "page"]),
  slug: z.string().min(1).max(512),
});

export function bodyParagraphs(body: string): string[] {
  const text = body.replace(/\r\n?/g, "\n").trim();
  return text ? text.split(/\n[ \t]*\n+/).map((paragraph) => paragraph.trim()) : [];
}

export function detailDescription(title: string, body: string): string {
  return Array.from(body.replace(/\s+/g, " ").trim()).slice(0, 160).join("") || title;
}

export const readPublishedPage = createServerOnlyFn(
  async (slug: string, identity: Awaited<ReturnType<typeof currentIdentity>>) => {
    const item = await websiteDb().customPage.findFirst({
      where: { slug, status: "PUBLISHED" },
      select: { title: true, body: true, bodyFormat: true, publishedAt: true, visibility: true },
    });
    if (!item) return { state: "not-found" as const };
    if (item.visibility === "INTERNAL") {
      if (!identity) return { state: "login" as const };
      if (identity.state === "unavailable") return { state: "unavailable" as const };
      if (!identity.member || !identity.roles.some((role) => role === "member" || role === "admin"))
        return { state: "not-found" as const };
    }
    return { state: "ready" as const, item };
  },
);

export const getPublicDetail = createServerFn({ method: "GET" })
  .validator(detailInput)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const where = { slug: data.slug, status: ContentStatus.PUBLISHED };
    const select = { title: true, body: true, bodyFormat: true, publishedAt: true } as const;

    try {
      const db = websiteDb();
      // Public reads must keep working if the identity service is unavailable.
      const pageVisibility =
        data.kind === "page"
          ? await db.customPage.findFirst({ where, select: { visibility: true } })
          : null;
      const page =
        data.kind === "page"
          ? await readPublishedPage(
              data.slug,
              pageVisibility?.visibility === "INTERNAL" ? await currentIdentity() : null,
            )
          : null;
      if (page && page.state !== "ready") return page;
      const item =
        data.kind === "blog"
          ? await db.blogPost.findFirst({ where, select })
          : data.kind === "news"
            ? await db.news.findFirst({ where, select })
            : page?.state === "ready"
              ? page.item
              : null;

      if (!item) return { state: "not-found" as const };
      const rich = item.bodyFormat === "RICH_HTML" ? sanitizeRichHtml(item.body) : null;
      let canonicalUrl: string | null = null;
      try {
        const section = data.kind === "blog" ? "blogs" : data.kind === "page" ? "pages" : "news";
        canonicalUrl = `${publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN)}/${section}/${encodeURIComponent(data.slug)}`;
      } catch {
        // Content remains readable when the optional public-origin setting is absent locally.
      }
      return {
        state: "ready" as const,
        item: {
          title: item.title,
          visibility: page?.state === "ready" ? page.item.visibility : ("PUBLIC" as const),
          body: rich?.html ?? item.body,
          bodyFormat: item.bodyFormat,
          description: detailDescription(item.title, rich?.text ?? item.body),
          canonicalUrl:
            page?.state === "ready" && page.item.visibility === "INTERNAL" ? null : canonicalUrl,
          publishedAt: item.publishedAt?.toISOString() ?? null,
        },
      };
    } catch {
      console.error("Website public detail database read failed");
      return { state: "unavailable" as const };
    }
  });
