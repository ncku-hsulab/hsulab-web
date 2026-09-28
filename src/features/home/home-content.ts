import document from "./home.html?raw";
import { localePath, type SiteLocale } from "@/shared/i18n/locales";
import { format, messages, type Messages } from "@/shared/i18n/messages";
import type { getNews } from "@/features/content/server/public-posts.functions";
import type { getPublications } from "@/features/publications/server/public-publications.functions";

const body = document.match(/<body>([\s\S]*?)<script type="module"/);

if (!body) throw new Error("Homepage content is incomplete");

type HomeData = {
  news: Awaited<ReturnType<typeof getNews>>;
  publications: Awaited<ReturnType<typeof getPublications>>;
};

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

/** Looks up `section.key` in the dictionary. */
function message(t: Messages, key: string): string {
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
      t,
    );
  if (typeof value !== "string") throw new Error(`Missing homepage message: ${key}`);
  return value;
}

/**
 * The HTML skeleton is repo-owned. `{{key}}` is interface text, `{{@/path}}` a site link in
 * the page language; every value, including database values, is escaped before insertion.
 */
function localizedSkeleton(locale: SiteLocale): string {
  const t = messages[locale];
  return (
    body![1]
      // Sign-in lives in the public menu; the static nav keeps only site sections.
      .replaceAll("<!--portal-link-->", "")
      .replace(/\{\{@([^}]+)\}\}/g, (_, path: string) => escapeHtml(localePath(locale, path)))
      .replace(/\{\{([\w.]+)\}\}/g, (_, key: string) => escapeHtml(message(t, key)))
  );
}

/** First three authors, lab members in bold, then "and N more". */
function authorLine(authors: { name: string; labMember: boolean }[], t: Messages): string {
  const shown = authors
    .slice(0, 3)
    .map((author) =>
      author.labMember ? `<strong>${escapeHtml(author.name)}</strong>` : escapeHtml(author.name),
    )
    .join(", ");
  return authors.length > 3
    ? `${shown} ${escapeHtml(format(t.publications.moreAuthors, { n: authors.length - 3 }))}`
    : shown;
}

function emptyNews(message: string): string {
  return `<div class="empty-news"><span class="empty-news__symbol" aria-hidden="true">○</span><div><h3>${escapeHtml(message)}</h3></div></div>`;
}

export function renderHomeContent({ news, publications }: HomeData, locale: SiteLocale): string {
  const t = messages[locale];
  const newsMarkup =
    news.state === "unavailable"
      ? emptyNews(t.home.newsUnavailable)
      : news.items.length === 0
        ? emptyNews(t.home.newsEmpty)
        : `<ol class="home-news-list">${news.items
            .slice(0, 3)
            .map(
              (item) =>
                `<li><a href="${escapeHtml(localePath(locale, `/news/${encodeURIComponent(item.slug)}`))}"${item.locale === locale ? "" : ` lang="${item.locale === "en" ? "en" : "zh-Hant"}"`}><span>${item.publishedAt ? escapeHtml(item.publishedAt.slice(0, 10)) : escapeHtml(t.nav.news)}</span><h3>${escapeHtml(item.title)}</h3><span aria-hidden="true">↗</span></a></li>`,
            )
            .join("")}</ol>`;
  const publicationMarkup =
    publications.state === "unavailable"
      ? `<li class="publication-empty">${escapeHtml(t.home.publicationsUnavailable)}</li>`
      : publications.items.length === 0
        ? `<li class="publication-empty">${escapeHtml(t.home.publicationsEmpty)}</li>`
        : publications.items
            .slice(0, 3)
            .map((item) => {
              const href =
                item.doiVerified && item.doi && /^10\.\d{4,9}\/\S+$/i.test(item.doi)
                  ? `https://doi.org/${encodeURIComponent(item.doi)}`
                  : null;
              // Type labels stay in English capitals on the homepage in both languages (design).
              const typeLabel = messages.en.publications.types[item.type].toUpperCase();
              return `<li><article class="publication"><span class="publication__year">${item.year}</span><div><p class="publication__type">${escapeHtml(typeLabel)} / ${escapeHtml(item.venue)}</p><h3>${escapeHtml(item.title)}</h3><p class="publication__authors">${authorLine(item.authors, t)}</p></div>${href ? `<a href="${href}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(format(t.home.openDoi, { title: item.title }))}">DOI <span aria-hidden="true">↗</span></a>` : ""}</article></li>`;
            })
            .join("");
  return localizedSkeleton(locale)
    .replace(/<!--latest-news-start-->[\s\S]*?<!--latest-news-end-->/, newsMarkup)
    .replace(
      /<!--selected-publications-start-->[\s\S]*?<!--selected-publications-end-->/,
      publicationMarkup,
    );
}
