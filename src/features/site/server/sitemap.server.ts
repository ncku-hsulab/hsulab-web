import { websiteDb } from "@/server/db.server";
import { ContentStatus } from "@/generated/prisma/enums.js";
import type { SiteLocale } from "@/lib/i18n/locales";
import { languageAlternates } from "@/lib/i18n/seo";

export type SitemapEntry = {
  path: string;
  updatedAt?: Date;
  /** Language versions of this page, including itself (`hreflang` → path). */
  alternates?: { hrefLang: string; path: string }[];
};

const staticPaths = [
  "",
  "/research",
  "/publications",
  "/news",
  "/blogs",
  "/blogs/series",
  "/members",
  "/brand",
];
const languages = ["zh", "en"] as const;

export function publicSiteOrigin(value: string | undefined): string {
  if (!value) throw new Error("WEBSITE_PUBLIC_ORIGIN is required for the sitemap");
  const url = new URL(value);
  if (url.href !== `${url.origin}/`) throw new Error("WEBSITE_PUBLIC_ORIGIN must be an origin");
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname))
    throw new Error("WEBSITE_PUBLIC_ORIGIN requires HTTPS outside localhost");
  return url.origin;
}

function xmlText(value: string): string {
  return value.replace(
    /[&<>"]/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char,
  );
}

export function renderSitemap(origin: string, entries: readonly SitemapEntry[]): string {
  // ponytail: one sitemap covers up to 50k URLs; add an index only if the site reaches that limit.
  if (entries.length > 50_000) throw new Error("Sitemap URL limit exceeded");
  const absolute = (path: string) => {
    const url = new URL(path, `${origin}/`);
    if (!path.startsWith("/") || url.origin !== origin) throw new Error("Invalid sitemap path");
    return xmlText(url.href);
  };
  const urls = entries.map(({ path, updatedAt, alternates = [] }) => {
    const links = alternates
      .map(
        (entry) =>
          `<xhtml:link rel="alternate" hreflang="${xmlText(entry.hrefLang)}" href="${absolute(entry.path)}"/>`,
      )
      .join("");
    return `<url><loc>${absolute(path)}</loc>${updatedAt ? `<lastmod>${updatedAt.toISOString()}</lastmod>` : ""}${links}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join("")}</urlset>`;
}

export async function publishedSitemapEntries(): Promise<SitemapEntry[]> {
  const db = websiteDb();
  const query = {
    where: { status: ContentStatus.PUBLISHED },
    select: { slug: true, updatedAt: true },
    orderBy: { slug: "asc" as const },
    take: 50_001,
  };
  const posts = (kind: "NEWS" | "BLOG") =>
    db.post.findMany({
      where: { status: ContentStatus.PUBLISHED, kind },
      select: { slug: true, locale: true, updatedAt: true },
      orderBy: { slug: "asc" },
      take: 50_001,
    });
  const [news, blogs, pages, members, series, outputs] = await Promise.all([
    posts("NEWS"),
    posts("BLOG"),
    db.customPage.findMany({ ...query, where: { ...query.where, visibility: "PUBLIC" } }),
    db.member.findMany({
      where: { isListed: true },
      select: { id: true },
      orderBy: { id: "asc" },
      take: 50_001,
    }),
    db.postSeries.findMany({
      where: { posts: { some: { status: ContentStatus.PUBLISHED } } },
      select: { slug: true },
      orderBy: { slug: "asc" },
    }),
    db.publication.findMany({
      where: { status: ContentStatus.PUBLISHED },
      select: { id: true },
      orderBy: { id: "asc" },
      take: 50_001,
    }),
  ]);
  // Interface pages exist in both languages; a post only in the languages it was written in.
  const bilingual = (path: string) =>
    languages.map((lang) => ({
      path: `/${lang}${path}`,
      alternates: languageAlternates(`/${lang}${path}`),
    }));
  const postEntries = (
    section: string,
    rows: { slug: string; locale: string; updatedAt: Date }[],
  ) => {
    const locales = new Map<string, SiteLocale[]>();
    for (const row of rows)
      locales.set(row.slug, [...(locales.get(row.slug) ?? []), row.locale === "EN" ? "en" : "zh"]);
    return rows.map((row) => {
      const path = `/${row.locale === "EN" ? "en" : "zh"}/${section}/${encodeURIComponent(row.slug)}`;
      return {
        path,
        updatedAt: row.updatedAt,
        alternates: languageAlternates(path, locales.get(row.slug)),
      };
    });
  };
  return [
    ...staticPaths.flatMap((path) => bilingual(path)),
    ...postEntries("news", news),
    ...postEntries("blogs", blogs),
    ...pages.map(({ slug, updatedAt }) => ({
      path: `/zh/pages/${encodeURIComponent(slug)}`,
      updatedAt,
    })),
    ...members.flatMap(({ id }) => bilingual(`/members/${encodeURIComponent(id)}`)),
    ...series.flatMap(({ slug }) => bilingual(`/blogs/series/${encodeURIComponent(slug)}`)),
    ...outputs.flatMap(({ id }) => bilingual(`/publications/${encodeURIComponent(id)}`)),
  ];
}
