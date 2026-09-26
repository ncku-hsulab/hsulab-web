import document from "./home.html?raw";
import type { getNews, getPublications } from "./public-content.functions";

const body = document.match(/<body>([\s\S]*?)<script type="module"/);

if (!body) throw new Error("Homepage content is incomplete");

// The HTML skeleton is repo-owned; every database value is escaped before insertion.
export const homeContent = body[1]
  .replace(
    "<!--portal-link-->",
    '<a href="/auth/login?returnTo=%2Fworkspace" data-site-account-link>登入</a>',
  )
  .replaceAll("<!--portal-link-->", "");

type HomeData = {
  news: Awaited<ReturnType<typeof getNews>>;
  publications: Awaited<ReturnType<typeof getPublications>>;
};

function escapeHtml(value: string): string {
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

function emptyNews(message: string): string {
  return `<div class="empty-news"><span class="empty-news__symbol" aria-hidden="true">○</span><div><h3>${message}</h3></div></div>`;
}

export function renderHomeContent({ news, publications }: HomeData): string {
  const newsMarkup =
    news.state === "unavailable"
      ? emptyNews("消息資料暫時無法讀取")
      : news.items.length === 0
        ? emptyNews("消息尚未上架")
        : `<ol class="home-news-list">${news.items
            .slice(0, 3)
            .map(
              (item) =>
                `<li><a href="/news/${encodeURIComponent(item.slug)}"><span>${item.publishedAt ? escapeHtml(item.publishedAt.slice(0, 10)) : "最新消息"}</span><h3>${escapeHtml(item.title)}</h3><span aria-hidden="true">↗</span></a></li>`,
            )
            .join("")}</ol>`;
  const publicationMarkup =
    publications.state === "unavailable"
      ? `<li class="publication-empty">出版品資料暫時無法讀取</li>`
      : publications.items.length === 0
        ? `<li class="publication-empty">出版品尚未上架</li>`
        : publications.items
            .slice(0, 3)
            .map((item) => {
              const href =
                item.doiVerified && item.doi && /^10\.\d{4,9}\/\S+$/i.test(item.doi)
                  ? `https://doi.org/${encodeURIComponent(item.doi)}`
                  : null;
              const typeLabel = {
                JOURNAL_ARTICLE: "JOURNAL ARTICLE",
                CONFERENCE_PAPER: "CONFERENCE PAPER",
                RESEARCH: "研究",
                RESEARCH_UPDATE: "研究進度",
                PROJECT: "專案",
              }[item.type];
              return `<li><article class="publication"><span class="publication__year">${item.year}</span><div><p class="publication__type">${typeLabel} / ${escapeHtml(item.venue)}</p><h3>${escapeHtml(item.title)}</h3><p class="publication__authors">${escapeHtml(item.authors.join(", "))}</p></div>${href ? `<a href="${href}" target="_blank" rel="noopener noreferrer" aria-label="開啟 ${escapeHtml(item.title)} DOI">DOI <span aria-hidden="true">↗</span></a>` : ""}</article></li>`;
            })
            .join("");
  return homeContent
    .replace(/<!--latest-news-start-->[\s\S]*?<!--latest-news-end-->/, newsMarkup)
    .replace(
      /<!--selected-publications-start-->[\s\S]*?<!--selected-publications-end-->/,
      publicationMarkup,
    );
}
