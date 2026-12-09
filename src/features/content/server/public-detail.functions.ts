import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { ContentStatus } from "@/generated/prisma/enums.js";
import { sanitizeRichHtml } from "@/features/rich-text/server/rich-content.server";
import { publicSiteOrigin } from "@/features/site/server/sitemap.server";
import { cacheControl } from "@/lib/cache-control";
import { pageReadState, type PageAccess } from "@/features/content/lib/page-read-state";

const detailInput = z.object({
  kind: z.literal("page"),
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
    const db = websiteDb();
    const select = {
      slug: true,
      title: true,
      body: true,
      bodyFormat: true,
      publishedAt: true,
      visibility: true,
    } as const;
    const item =
      (await db.customPage.findFirst({
        where: { slug, status: "PUBLISHED" },
        select,
      })) ??
      (await db.customPage.findFirst({
        where: { status: "PUBLISHED", visibility: "PUBLIC", slugHistory: { some: { slug } } },
        select,
      }));
    return pageReadState(item, pageAccess(identity));
  },
);

/** The visitor's access level, from an identity that the server has looked up. */
function pageAccess(identity: Awaited<ReturnType<typeof currentIdentity>>): PageAccess {
  if (!identity) return "anonymous";
  if (identity.state === "unavailable") return "unavailable";
  return identityLevel(identity) ? "signed-in" : "no-role";
}

export const getPublicDetail = createServerFn({ method: "GET" })
  .validator(detailInput)
  .handler(async ({ data }) => {
    // Public pages are cacheable once read; members-only pages and failures stay private.
    setResponseHeader("Cache-Control", cacheControl.privatePage);
    const where = { slug: data.slug, status: ContentStatus.PUBLISHED };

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
              // Only a known public page skips the identity lookup; a missing or internal slug
              // needs it, so a signed-in visitor still gets an accurate answer.
              pageVisibility?.visibility === "PUBLIC" ? null : await currentIdentity(),
            )
          : null;
      if (page && page.state !== "ready") return page;
      const item = page?.state === "ready" ? page.item : null;

      if (!item) return { state: "not-found" as const };
      const rich =
        item.bodyFormat === "RICH_HTML"
          ? sanitizeRichHtml(item.body, { images: "published" })
          : null;
      let canonicalUrl: string | null = null;
      try {
        // Custom pages are written in Chinese; the Chinese URL is canonical.
        canonicalUrl = `${publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN)}/zh/pages/${encodeURIComponent(item.slug)}`;
      } catch {
        // Content remains readable when the optional public-origin setting is absent locally.
      }
      const visibility = page?.state === "ready" ? page.item.visibility : ("PUBLIC" as const);
      // An old slug answers with a redirect, which stays private.
      if (visibility === "PUBLIC" && item.slug === data.slug)
        setResponseHeader("Cache-Control", cacheControl.publicPage);
      return {
        state: "ready" as const,
        item: {
          slug: item.slug,
          title: item.title,
          visibility,
          body: rich?.html ?? item.body,
          bodyFormat: item.bodyFormat,
          description: detailDescription(item.title, rich?.text ?? item.body),
          canonicalUrl:
            page?.state === "ready" && page.item.visibility === "INTERNAL" ? null : canonicalUrl,
          publishedAt: item.publishedAt?.toISOString() ?? null,
          // Custom pages are written in Chinese only.
          availableLocales: ["zh" as const],
        },
      };
    } catch {
      console.error("Website public detail database read failed");
      return { state: "unavailable" as const };
    }
  });
