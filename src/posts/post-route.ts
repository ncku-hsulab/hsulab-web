import { notFound } from "@tanstack/react-router";
import { z } from "zod";
import { isLocale, type SiteLocale } from "../i18n/locales";
import { messages } from "../i18n/messages";
import { getPublicPost, getPublicPosts } from "../public-posts.functions";
import { jsonLd } from "../structured-data";
import detailCss from "../public-detail.css?url";
import postsCss from "./posts.css?url";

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
    links: [{ rel: "stylesheet", href: postsCss }],
  };
}

export async function loadPost(kind: Kind, lang: string, slug: string) {
  const result = await getPublicPost({ data: { kind, slug, locale: langOf(lang) } });
  if (result.state === "not-found") throw notFound();
  if (result.state === "unavailable") throw new Error("Public post unavailable");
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
    links: [
      { rel: "stylesheet", href: detailCss },
      { rel: "stylesheet", href: postsCss },
      ...(canonical ? [{ rel: "canonical", href: canonical }] : []),
    ],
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
