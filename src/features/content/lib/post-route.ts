import { notFound, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { isLocale, type SiteLocale } from "@/lib/i18n/locales";
import { messages } from "@/lib/i18n/messages";
import { getPublicPost, getPublicPosts } from "@/features/content/server/public-posts.functions";
import { jsonLd } from "@/features/site/lib/structured-data";

type Kind = "blog" | "news";
const sections = { blog: "blogs", news: "news" } as const;

// Every filter is optional so plain list URLs stay clean; `filtersOf` fills the defaults.
export const postListSearch = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  category: z.string().max(80).optional().catch(undefined),
  series: z.string().max(80).optional().catch(undefined),
  tag: z.string().trim().max(40).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100).optional().catch(undefined),
});
type ListSearch = z.infer<typeof postListSearch>;

export function filtersOf(search: ListSearch) {
  return {
    q: search.q ?? "",
    category: search.category ?? "",
    series: search.series ?? "",
    tag: search.tag ?? "",
    page: search.page ?? 1,
  };
}

export const langOf = (value: string): SiteLocale => (isLocale(value) ? value : "zh");

export function loadPostList(kind: Kind, lang: string, search: ListSearch) {
  return getPublicPosts({ data: { kind, locale: langOf(lang), ...filtersOf(search) } });
}

export function postListHead(kind: Kind, lang: string, search: ListSearch) {
  const t = messages[langOf(lang)];
  const title = `${kind === "blog" ? t.nav.blogs : t.nav.news} — HsuLab`;
  const description = kind === "blog" ? t.meta.blogsDescription : t.meta.newsDescription;
  const filtered =
    search.q || (search.page ?? 1) > 1 || search.tag || search.category || search.series;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      ...(filtered ? [{ name: "robots", content: "noindex, follow" }] : []),
    ],
  };
}

export async function loadPost(kind: Kind, lang: string, slug: string) {
  const result = await getPublicPost({ data: { kind, slug, locale: langOf(lang) } });
  if (result.state === "not-found") throw notFound();
  if (result.state === "unavailable") throw new Error("Public post unavailable");
  if (result.post.slug !== slug)
    throw redirect({
      to: kind === "blog" ? "/$lang/blogs/$slug" : "/$lang/news/$slug",
      params: { lang: langOf(lang), slug: result.post.slug },
      statusCode: 301,
      headers: { "Cache-Control": "private, no-store" },
    });
  return result.post;
}

type LoadedPost = Awaited<ReturnType<typeof loadPost>>;

export function postHead(kind: Kind, lang: string, post: LoadedPost | undefined) {
  const origin = post?.origin ?? null;
  const t = messages[langOf(lang)];
  const title = post
    ? `${post.title} — HsuLab`
    : `${kind === "blog" ? t.nav.blogs : t.nav.news} — HsuLab`;
  const description = post?.description ?? t.posts.unavailable;
  // A fallback in the other language points search engines at the original.
  const canonical =
    post && origin
      ? `${origin}/${post.locale}/${sections[kind]}/${encodeURIComponent(post.slug)}`
      : null;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "article" },
      ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      ...(post ? [] : [{ name: "robots", content: "noindex" }]),
    ],
    links: canonical ? [{ rel: "canonical", href: canonical }] : [],
    scripts: post
      ? [
          {
            type: "application/ld+json",
            children: jsonLd({
              "@context": "https://schema.org",
              "@type": kind === "blog" ? "BlogPosting" : "NewsArticle",
              headline: post.title,
              description: post.description,
              inLanguage: post.locale === "en" ? "en" : "zh-Hant",
              ...(post.publishedAt ? { datePublished: post.publishedAt } : {}),
              dateModified: post.updatedAt,
              ...(post.authors.length
                ? {
                    author: post.authors.map((author) => ({
                      "@type": "Person",
                      name: author.name,
                    })),
                  }
                : {}),
              ...(post.tags.length ? { keywords: post.tags.join(", ") } : {}),
              ...(canonical ? { url: canonical } : {}),
            }),
          },
          ...(origin
            ? [
                {
                  type: "application/ld+json",
                  children: jsonLd({
                    "@context": "https://schema.org",
                    "@type": "BreadcrumbList",
                    itemListElement: [
                      { name: "HsuLab", path: `/${post.locale}` },
                      {
                        name: kind === "blog" ? t.nav.blogs : t.nav.news,
                        path: `/${post.locale}/${sections[kind]}`,
                      },
                      {
                        name: post.title,
                        path: `/${post.locale}/${sections[kind]}/${encodeURIComponent(post.slug)}`,
                      },
                    ].map((entry, index) => ({
                      "@type": "ListItem",
                      position: index + 1,
                      name: entry.name,
                      item: `${origin}${entry.path}`,
                    })),
                  }),
                },
              ]
            : []),
        ]
      : [],
  };
}
