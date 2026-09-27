import { websiteDb } from "./db.server";
import { ContentStatus } from "./generated/prisma/enums.js";

export type SitemapEntry = { path: string; updatedAt?: Date };

const staticPaths = ["", "/research", "/publications", "/news", "/blogs", "/members"];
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
  const urls = entries.map(({ path, updatedAt }) => {
    const url = new URL(path, `${origin}/`);
    if (!path.startsWith("/") || url.origin !== origin) throw new Error("Invalid sitemap path");
    return `<url><loc>${xmlText(url.href)}</loc>${updatedAt ? `<lastmod>${updatedAt.toISOString()}</lastmod>` : ""}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`;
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
  const [news, blogs, pages, members] = await Promise.all([
    posts("NEWS"),
    posts("BLOG"),
    db.customPage.findMany({ ...query, where: { ...query.where, visibility: "PUBLIC" } }),
    db.member.findMany({
      where: { isListed: true },
      select: { id: true },
      orderBy: { id: "asc" },
      take: 50_001,
    }),
  ]);
  // Each post is listed once, at the language it was written in; interface pages in both.
  const postPath =
    (section: string) => (post: { slug: string; locale: string; updatedAt: Date }) => ({
      path: `/${post.locale === "EN" ? "en" : "zh"}/${section}/${encodeURIComponent(post.slug)}`,
      updatedAt: post.updatedAt,
    });
  return [
    ...languages.flatMap((lang) => staticPaths.map((path) => ({ path: `/${lang}${path}` }))),
    ...news.map(postPath("news")),
    ...blogs.map(postPath("blogs")),
    ...pages.map(({ slug, updatedAt }) => ({
      path: `/zh/pages/${encodeURIComponent(slug)}`,
      updatedAt,
    })),
    ...languages.flatMap((lang) =>
      members.map(({ id }) => ({ path: `/${lang}/members/${encodeURIComponent(id)}` })),
    ),
  ];
}
