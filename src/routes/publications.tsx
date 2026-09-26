import { createFileRoute } from "@tanstack/react-router";
import { getPublications } from "../public-content.functions";
import { PublicLayout } from "../public-layout";
import { useState } from "react";
const names = {
  JOURNAL_ARTICLE: "期刊論文",
  CONFERENCE_PAPER: "會議論文",
  RESEARCH: "研究",
  RESEARCH_UPDATE: "研究進度",
  PROJECT: "專案",
};

function doiHref(doi: string | null): string | null {
  if (!doi) return null;
  const value = doi.trim();
  return /^10\.\d{4,9}\/\S+$/i.test(value) ? `https://doi.org/${encodeURIComponent(value)}` : null;
}

export const Route = createFileRoute("/publications")({
  loader: () => getPublications(),
  head: () => ({
    meta: [
      { title: "出版品與成果 — HsuLab" },
      { name: "description", content: "瀏覽 HsuLab 已發布的出版品與成果。" },
      { property: "og:title", content: "出版品與成果 — HsuLab" },
      { property: "og:description", content: "瀏覽 HsuLab 已發布的出版品與 DOI 連結。" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Publications,
});

function Publications() {
  const result = Route.useLoaderData();
  const [category, setCategory] = useState("all");

  return (
    <PublicLayout current="publications">
      <div className="inner-meta">研究成果 / SELECTED PUBLICATIONS</div>
      <h1>出版品與成果</h1>
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>出版品資料暫時無法讀取，請稍後再試。</p>
        </output>
      ) : result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>出版品尚未上架</p>
        </output>
      ) : (
        <>
          <nav aria-label="成果類別" className="output-categories">
            {Object.entries({ all: "全部", ...names }).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={category === key}
                onClick={() => setCategory(key)}
              >
                {label}
              </button>
            ))}
          </nav>
          <ol className="publication-list">
            {result.items
              .filter((publication) => category === "all" || publication.type === category)
              .map((publication) => {
                const href = publication.doiVerified ? doiHref(publication.doi) : null;
                return (
                  <li key={publication.id} id={`publication-${publication.id}`}>
                    <article className="publication">
                      <span className="publication__year">{publication.year}</span>
                      <div>
                        <p className="publication__type">
                          {names[publication.type]} / {publication.venue}
                        </p>
                        <h2>{publication.title}</h2>
                        <p className="publication__authors">{publication.authors.join(", ")}</p>
                        {publication.summary && <p>{publication.summary}</p>}
                        {publication.progress && <p>{publication.progress}</p>}
                        {publication.body && (
                          <details>
                            <summary>閱讀內容</summary>
                            <div
                              className="public-detail__body"
                              dangerouslySetInnerHTML={{ __html: publication.body }}
                            />
                          </details>
                        )}
                        {publication.projectUrl && (
                          <a href={publication.projectUrl} rel="noopener noreferrer">
                            專案網站 ↗
                          </a>
                        )}
                      </div>
                      {href && (
                        <a href={href} aria-label={`開啟 ${publication.title} DOI`}>
                          DOI <span aria-hidden="true">↗</span>
                        </a>
                      )}
                    </article>
                  </li>
                );
              })}
          </ol>
        </>
      )}
    </PublicLayout>
  );
}
