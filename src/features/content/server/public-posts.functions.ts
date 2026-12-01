import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { siteLocales, type SiteLocale } from "@/lib/i18n/locales";
import { ContentStatus, Locale, PostKind } from "@/generated/prisma/enums.js";
import { anchorHeadings, sanitizeRichHtml } from "@/features/rich-text/server/rich-content.server";
import { bodyParagraphs, detailDescription } from "./public-detail.functions";
import { publicSiteOrigin } from "@/features/site/server/sitemap.server";
import { cacheControl } from "@/lib/cache-control";

const localeSchema = z.enum(siteLocales).catch("zh");
const kindSchema = z.enum(["blog", "news"]);
const slugFilter = z
  .string()
  .max(80)
  .regex(/^[a-z0-9-]*$/)
  .catch("");

export const postListSchema = z.object({
  kind: kindSchema,
  locale: localeSchema,
  q: z.string().trim().max(80).catch(""),
  category: slugFilter,
  series: slugFilter,
  tag: z.string().trim().max(40).catch(""),
  page: z.coerce.number().int().min(1).max(100).catch(1),
});

const kinds = { blog: PostKind.BLOG, news: PostKind.NEWS } as const;
const toLocale = (value: Locale): SiteLocale => (value === Locale.EN ? "en" : "zh");
const pageSize = 12;

/** Picks one row per slug: the requested language when it exists, otherwise the original. */
function preferLocale<T extends { slug: string; locale: Locale }>(rows: T[], locale: SiteLocale) {
  const wanted = locale === "en" ? Locale.EN : Locale.ZH;
  const bySlug = new Map<string, T>();
  for (const row of rows) {
    const current = bySlug.get(row.slug);
    if (!current || (current.locale !== wanted && row.locale === wanted)) bySlug.set(row.slug, row);
  }
  return [...bySlug.values()];
}

export function localized(locale: SiteLocale, zh: string, en: string | null | undefined) {
  return locale === "en" && en ? en : zh;
}

const authorSelect = {
  orderBy: { position: "asc" as const },
  select: {
    externalName: true,
    member: {
      select: { id: true, slug: true, displayName: true, isListed: true, avatarUpdatedAt: true },
    },
  },
};
function authorList(
  authors: {
    externalName: string | null;
    member: {
      id: string;
      slug: string;
      displayName: string;
      isListed: boolean;
      avatarUpdatedAt: Date | null;
    } | null;
  }[],
) {
  return authors.map((author) => ({
    name: author.member?.displayName ?? author.externalName ?? "",
    // Only listed members have a public page and a public photo.
    memberId: author.member?.isListed ? author.member.id : null,
    memberSlug: author.member?.isListed ? author.member.slug : null,
    avatarUrl:
      author.member?.isListed && author.member.avatarUpdatedAt
        ? `/media/members/${encodeURIComponent(author.member.id)}/avatar`
        : null,
  }));
}

function literal(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

export const listPublicPosts = createServerOnlyFn(async (input: unknown) => {
  const { kind, locale, q, category, series, tag, page } = postListSchema.parse(input);
  const db = websiteDb();
  const needle = literal(q);
  const rows = await db.post.findMany({
    where: {
      kind: kinds[kind],
      status: ContentStatus.PUBLISHED,
      ...(category ? { category: { slug: category } } : {}),
      ...(series ? { series: { slug: series } } : {}),
      ...(tag ? { tags: { some: { tag: { equals: tag, mode: "insensitive" } } } } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: needle, mode: "insensitive" } },
              { summary: { contains: needle, mode: "insensitive" } },
              { body: { contains: needle, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    // A series reads in its own order; everything else newest first.
    orderBy: series
      ? [{ seriesPosition: { sort: "asc", nulls: "last" } }, { publishedAt: "asc" }, { id: "asc" }]
      : [{ publishedAt: "desc" }, { id: "desc" }],
    take: 2000,
    select: {
      id: true,
      slug: true,
      locale: true,
      title: true,
      summary: true,
      body: true,
      bodyFormat: true,
      publishedAt: true,
      category: { select: { slug: true, nameZh: true, nameEn: true } },
      series: { select: { slug: true, titleZh: true, titleEn: true } },
      seriesPosition: true,
      tags: { select: { tag: true }, orderBy: { tag: "asc" } },
      authors: authorSelect,
    },
  });
  const posts = preferLocale(rows, locale);
  const [categories, seriesList] = await Promise.all([
    db.postCategory.findMany({
      where: { posts: { some: { kind: kinds[kind], status: ContentStatus.PUBLISHED } } },
      orderBy: [{ position: "asc" }, { nameZh: "asc" }],
      select: { slug: true, nameZh: true, nameEn: true },
    }),
    db.postSeries.findMany({
      where: { posts: { some: { kind: kinds[kind], status: ContentStatus.PUBLISHED } } },
      orderBy: { titleZh: "asc" },
      select: {
        slug: true,
        titleZh: true,
        titleEn: true,
        descriptionZh: true,
        descriptionEn: true,
      },
    }),
  ]);
  const activeSeries = seriesList.find((entry) => entry.slug === series);
  return {
    items: posts.slice((page - 1) * pageSize, page * pageSize).map((post) => {
      const text =
        post.bodyFormat === "RICH_HTML"
          ? sanitizeRichHtml(post.body, { images: "published" }).text
          : bodyParagraphs(post.body).join(" ");
      return {
        id: post.id,
        slug: post.slug,
        locale: toLocale(post.locale),
        title: post.title,
        summary: post.summary || detailDescription(post.title, text),
        publishedAt: post.publishedAt?.toISOString() ?? null,
        category: post.category
          ? {
              slug: post.category.slug,
              name: localized(locale, post.category.nameZh, post.category.nameEn),
            }
          : null,
        series: post.series
          ? {
              slug: post.series.slug,
              title: localized(locale, post.series.titleZh, post.series.titleEn),
              position: post.seriesPosition,
            }
          : null,
        tags: post.tags.map((entry) => entry.tag),
        authors: authorList(post.authors),
      };
    }),
    total: posts.length,
    hasMore: posts.length > page * pageSize,
    categories: categories.map((entry) => ({
      slug: entry.slug,
      name: localized(locale, entry.nameZh, entry.nameEn),
    })),
    series: seriesList.map((entry) => ({
      slug: entry.slug,
      title: localized(locale, entry.titleZh, entry.titleEn),
    })),
    activeSeries: activeSeries
      ? {
          slug: activeSeries.slug,
          title: localized(locale, activeSeries.titleZh, activeSeries.titleEn),
          description: localized(
            locale,
            activeSeries.descriptionZh ?? "",
            activeSeries.descriptionEn,
          ),
        }
      : null,
  };
});

export const readPublicPost = createServerOnlyFn(
  async (input: { kind: "blog" | "news"; slug: string; locale: SiteLocale }) => {
    const db = websiteDb();
    const published = { kind: kinds[input.kind], status: ContentStatus.PUBLISHED };
    let versions = await db.post.findMany({
      where: { ...published, slug: input.slug },
      select: { id: true, locale: true, slug: true },
    });
    if (!versions.length) {
      const history = await db.postSlugHistory.findMany({
        where: { slug: input.slug, post: { kind: kinds[input.kind] } },
        select: { post: { select: { slug: true } } },
      });
      const destinations = [...new Set(history.map((entry) => entry.post.slug))];
      if (destinations.length !== 1 || destinations[0] === input.slug) return null;
      versions = await db.post.findMany({
        where: { ...published, slug: destinations[0]! },
        select: { id: true, locale: true, slug: true },
      });
    }
    const chosen = preferLocale(versions, input.locale)[0];
    if (!chosen) return null;
    const post = await db.post.findFirst({
      where: { id: chosen.id, slug: chosen.slug, status: ContentStatus.PUBLISHED },
      select: {
        slug: true,
        locale: true,
        title: true,
        summary: true,
        body: true,
        bodyFormat: true,
        publishedAt: true,
        updatedAt: true,
        category: { select: { slug: true, nameZh: true, nameEn: true } },
        series: { select: { id: true, slug: true, titleZh: true, titleEn: true } },
        tags: { select: { tag: true }, orderBy: { tag: "asc" } },
        authors: authorSelect,
        publications: {
          where: { publication: { status: ContentStatus.PUBLISHED } },
          select: {
            publication: {
              select: {
                id: true,
                slug: true,
                title: true,
                titleEn: true,
                year: true,
                venue: true,
                type: true,
                showcased: true,
              },
            },
          },
        },
      },
    });
    if (!post) return null;
    const seriesPosts = post.series
      ? preferLocale(
          await db.post.findMany({
            where: { seriesId: post.series.id, status: ContentStatus.PUBLISHED },
            orderBy: [{ seriesPosition: "asc" }, { publishedAt: "asc" }],
            select: { slug: true, locale: true, title: true, kind: true, seriesPosition: true },
          }),
          input.locale,
        )
      : [];
    const rich =
      post.bodyFormat === "RICH_HTML" ? sanitizeRichHtml(post.body, { images: "published" }) : null;
    const anchored = rich ? anchorHeadings(rich.html) : null;
    const text = rich?.text ?? post.body;
    // About 400 Chinese characters or 220 English words a minute.
    const readingMinutes = Math.max(
      1,
      Math.round(
        post.locale === Locale.EN
          ? text.split(/\s+/).filter(Boolean).length / 220
          : Array.from(text.replace(/\s/g, "")).length / 400,
      ),
    );
    let origin: string | null = null;
    try {
      origin = publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
    } catch {
      // Local previews render without a configured public origin.
    }
    return {
      origin,
      id: chosen.id,
      slug: post.slug,
      locale: toLocale(post.locale),
      availableLocales: versions.map((entry) => toLocale(entry.locale)),
      title: post.title,
      summary: post.summary,
      description: post.summary || detailDescription(post.title, text),
      body: anchored?.html ?? post.body,
      outline: anchored?.outline ?? [],
      readingMinutes,
      bodyFormat: post.bodyFormat,
      publishedAt: post.publishedAt?.toISOString() ?? null,
      updatedAt: post.updatedAt.toISOString(),
      category: post.category
        ? {
            slug: post.category.slug,
            name: localized(input.locale, post.category.nameZh, post.category.nameEn),
          }
        : null,
      tags: post.tags.map((entry) => entry.tag),
      authors: authorList(post.authors),
      series: post.series
        ? {
            slug: post.series.slug,
            title: localized(input.locale, post.series.titleZh, post.series.titleEn),
            posts: seriesPosts.map((entry) => ({
              slug: entry.slug,
              kind: entry.kind === PostKind.NEWS ? ("news" as const) : ("blog" as const),
              title: entry.title,
              current: entry.slug === post.slug && entry.kind === kinds[input.kind],
            })),
          }
        : null,
      publications: post.publications.map(({ publication: { titleEn, ...publication } }) => ({
        ...publication,
        title: localized(input.locale, publication.title, titleEn),
      })),
    };
  },
);

export const getPublicPosts = createServerFn({ method: "GET" })
  .validator(postListSchema)
  .handler(async ({ data }) => {
    try {
      return { state: "ready" as const, ...(await listPublicPosts(data)) };
    } catch {
      console.error("Website public post list read failed");
      return { state: "unavailable" as const };
    }
  });

export const getPublicPost = createServerFn({ method: "GET" })
  .validator(z.object({ kind: kindSchema, slug: z.string().min(1).max(512), locale: localeSchema }))
  .handler(async ({ data }) => {
    // Published blog and news posts are public; during SSR this also sets the page's policy.
    setResponseHeader("Cache-Control", cacheControl.privatePage);
    try {
      const post = await readPublicPost(data);
      // An old slug answers with a redirect, which stays private.
      if (post?.slug === data.slug) setResponseHeader("Cache-Control", cacheControl.publicPage);
      return post ? { state: "ready" as const, post } : { state: "not-found" as const };
    } catch {
      console.error("Website public post read failed");
      return { state: "unavailable" as const };
    }
  });

/** Latest news for the homepage, one row per story. */
export const readLatestNews = createServerOnlyFn(async (locale: SiteLocale, take = 3) => {
  const rows = await websiteDb().post.findMany({
    where: { kind: PostKind.NEWS, status: ContentStatus.PUBLISHED },
    orderBy: { publishedAt: "desc" },
    take: take * 4,
    select: { slug: true, locale: true, title: true, publishedAt: true },
  });
  return preferLocale(rows, locale)
    .slice(0, take)
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      locale: toLocale(item.locale),
      publishedAt: item.publishedAt?.toISOString(),
    }));
});

/** Every series that has a published post, with its size and most recent update. */
export const listPublicSeries = createServerOnlyFn(async (locale: SiteLocale) => {
  const rows = await websiteDb().postSeries.findMany({
    where: { posts: { some: { status: ContentStatus.PUBLISHED } } },
    select: {
      slug: true,
      titleZh: true,
      titleEn: true,
      descriptionZh: true,
      descriptionEn: true,
      posts: {
        where: { status: ContentStatus.PUBLISHED },
        orderBy: [{ seriesPosition: { sort: "asc", nulls: "last" } }, { publishedAt: "asc" }],
        select: { slug: true, kind: true, locale: true, title: true, publishedAt: true },
      },
    },
  });
  return rows
    .map((row) => {
      const posts = preferLocale(row.posts, locale);
      const latest = posts.reduce<Date | null>(
        (value, post) =>
          post.publishedAt && (!value || post.publishedAt > value) ? post.publishedAt : value,
        null,
      );
      return {
        slug: row.slug,
        title: localized(locale, row.titleZh, row.titleEn),
        description: localized(locale, row.descriptionZh ?? "", row.descriptionEn),
        count: posts.length,
        latestAt: latest?.toISOString() ?? null,
        preview: posts.slice(0, 3).map((post) => post.title),
      };
    })
    .sort((a, b) => (b.latestAt ?? "").localeCompare(a.latestAt ?? ""));
});

/** One series in reading order, across blog and news. */
export const readPublicSeries = createServerOnlyFn(async (slug: string, locale: SiteLocale) => {
  const row = await websiteDb().postSeries.findUnique({
    where: { slug },
    select: {
      slug: true,
      titleZh: true,
      titleEn: true,
      descriptionZh: true,
      descriptionEn: true,
      posts: {
        where: { status: ContentStatus.PUBLISHED },
        orderBy: [{ seriesPosition: { sort: "asc", nulls: "last" } }, { publishedAt: "asc" }],
        select: {
          id: true,
          slug: true,
          kind: true,
          locale: true,
          title: true,
          summary: true,
          body: true,
          bodyFormat: true,
          publishedAt: true,
          seriesPosition: true,
          authors: authorSelect,
        },
      },
    },
  });
  if (!row) return null;
  const posts = preferLocale(row.posts, locale);
  if (!posts.length) return null;
  let origin: string | null = null;
  try {
    origin = publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
  } catch {
    // Local previews render without a configured public origin.
  }
  return {
    origin,
    slug: row.slug,
    title: localized(locale, row.titleZh, row.titleEn),
    description: localized(locale, row.descriptionZh ?? "", row.descriptionEn),
    posts: posts.map((post, index) => {
      const text =
        post.bodyFormat === "RICH_HTML"
          ? sanitizeRichHtml(post.body, { images: "published" }).text
          : bodyParagraphs(post.body).join(" ");
      return {
        id: post.id,
        slug: post.slug,
        kind: post.kind === PostKind.NEWS ? ("news" as const) : ("blog" as const),
        locale: toLocale(post.locale),
        number: post.seriesPosition ?? index + 1,
        title: post.title,
        summary: post.summary || detailDescription(post.title, text),
        publishedAt: post.publishedAt?.toISOString() ?? null,
        authors: authorList(post.authors),
      };
    }),
  };
});

/** Blog categories with published posts, for the tabs shared by the blog and series pages. */
export const listBlogCategories = createServerOnlyFn(async (locale: SiteLocale) => {
  const rows = await websiteDb().postCategory.findMany({
    where: { posts: { some: { kind: PostKind.BLOG, status: ContentStatus.PUBLISHED } } },
    orderBy: [{ position: "asc" }, { nameZh: "asc" }],
    select: { slug: true, nameZh: true, nameEn: true },
  });
  return rows.map((row) => ({ slug: row.slug, name: localized(locale, row.nameZh, row.nameEn) }));
});

export const getPublicSeriesList = createServerFn({ method: "GET" })
  .validator(z.object({ locale: localeSchema }))
  .handler(async ({ data }) => {
    try {
      const [items, categories] = await Promise.all([
        listPublicSeries(data.locale),
        listBlogCategories(data.locale),
      ]);
      return { state: "ready" as const, items, categories };
    } catch {
      console.error("Website public series list read failed");
      return { state: "unavailable" as const, items: [], categories: [] };
    }
  });

export const getPublicSeries = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().min(1).max(80), locale: localeSchema }))
  .handler(async ({ data }) => {
    try {
      const [series, categories] = await Promise.all([
        readPublicSeries(data.slug, data.locale),
        listBlogCategories(data.locale),
      ]);
      return series
        ? { state: "ready" as const, series: { ...series, categories } }
        : { state: "not-found" as const };
    } catch {
      console.error("Website public series read failed");
      return { state: "unavailable" as const };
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
