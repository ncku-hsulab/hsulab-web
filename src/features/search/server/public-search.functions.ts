import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { ContentStatus } from "@/generated/prisma/enums.js";
import { websiteDb } from "@/server/db.server";
import { outputHref } from "@/features/publications/lib/output-links";

export const publicSearchSchema = z.object({
  q: z.string().trim().max(80).catch(""),
  type: z.enum(["all", "news", "blog", "publication", "page"]).catch("all"),
  page: z.coerce.number().int().min(1).max(100).catch(1),
});

type SearchInput = z.infer<typeof publicSearchSchema>;
type Kind = Exclude<SearchInput["type"], "all">;
type Item = { kind: Kind; id: string; title: string; href: string; detail: string };

function literalQuery(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export const searchPublicContent = createServerOnlyFn(async (input: unknown) => {
  const { q, type, page } = publicSearchSchema.parse(input);
  if (type === "all" && !q)
    return {
      state: "ready" as const,
      items: [] as Item[],
      hasMore: false,
      moreKinds: [] as Kind[],
    };

  const db = websiteDb();
  const needle = literalQuery(q);
  const take = type === "all" ? 6 : 21;
  const skip = type === "all" ? 0 : (page - 1) * 20;
  const whereText = q
    ? {
        OR: [
          { title: { contains: needle, mode: "insensitive" as const } },
          { body: { contains: needle, mode: "insensitive" as const } },
        ],
      }
    : {};

  try {
    const [news, blogs, publications, pages] = await Promise.all([
      type === "all" || type === "news"
        ? db.post.findMany({
            where: { kind: "NEWS", status: ContentStatus.PUBLISHED, ...whereText },
            orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
            take,
            skip,
            select: { id: true, slug: true, title: true, publishedAt: true },
          })
        : Promise.resolve([]),
      type === "all" || type === "blog"
        ? db.post.findMany({
            where: { kind: "BLOG", status: ContentStatus.PUBLISHED, ...whereText },
            orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
            take,
            skip,
            select: { id: true, slug: true, title: true, publishedAt: true },
          })
        : Promise.resolve([]),
      type === "all" || type === "publication"
        ? db.publication.findMany({
            where: {
              status: ContentStatus.PUBLISHED,
              ...(q
                ? {
                    OR: [
                      { title: { contains: needle, mode: "insensitive" as const } },
                      { venue: { contains: needle, mode: "insensitive" as const } },
                      { doi: { contains: needle, mode: "insensitive" as const } },
                    ],
                  }
                : {}),
            },
            orderBy: [{ year: "desc" }, { title: "asc" }, { id: "asc" }],
            take,
            skip,
            select: { id: true, slug: true, title: true, venue: true, year: true, showcased: true },
          })
        : Promise.resolve([]),
      type === "all" || type === "page"
        ? db.customPage.findMany({
            where: { status: ContentStatus.PUBLISHED, visibility: "PUBLIC", ...whereText },
            orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
            take,
            skip,
            select: { id: true, slug: true, title: true, publishedAt: true },
          })
        : Promise.resolve([]),
    ]);

    const limit = type === "all" ? 5 : 20;
    return {
      state: "ready" as const,
      items: [
        ...news.slice(0, limit).map((item) => ({
          kind: "news" as const,
          id: item.id,
          title: item.title,
          href: `/news/${encodeURIComponent(item.slug)}`,
          detail: item.publishedAt?.toISOString().slice(0, 10) ?? "最新消息",
        })),
        ...blogs.slice(0, limit).map((item) => ({
          kind: "blog" as const,
          id: item.id,
          title: item.title,
          href: `/blogs/${encodeURIComponent(item.slug)}`,
          detail: item.publishedAt?.toISOString().slice(0, 10) ?? "部落格",
        })),
        ...publications.slice(0, limit).map((item) => ({
          kind: "publication" as const,
          id: item.id,
          title: item.title,
          href: outputHref(item),
          detail: `${item.year} · ${item.venue}`,
        })),
        ...pages.slice(0, limit).map((item) => ({
          kind: "page" as const,
          id: item.id,
          title: item.title,
          href: `/pages/${encodeURIComponent(item.slug)}`,
          detail: item.publishedAt?.toISOString().slice(0, 10) ?? "公開頁面",
        })),
      ] satisfies Item[],
      // ponytail: offset pages stop at 100; move to cursors if published content exceeds 2,000 per type.
      hasMore:
        (type === "all" || page < 100) &&
        (news.length > limit ||
          blogs.length > limit ||
          publications.length > limit ||
          pages.length > limit),
      moreKinds: [
        ...(news.length > limit ? ["news" as const] : []),
        ...(blogs.length > limit ? ["blog" as const] : []),
        ...(publications.length > limit ? ["publication" as const] : []),
        ...(pages.length > limit ? ["page" as const] : []),
      ],
    };
  } catch {
    console.error("Website public search database read failed");
    return {
      state: "unavailable" as const,
      items: [] as Item[],
      hasMore: false,
      moreKinds: [] as Kind[],
    };
  }
});

export const getPublicSearch = createServerFn({ method: "GET" })
  .validator(publicSearchSchema)
  .handler(({ data }) => searchPublicContent(data));
