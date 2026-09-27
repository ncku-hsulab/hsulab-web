import { createFileRoute } from "@tanstack/react-router";
import { getPublications } from "../../public-content.functions";
import { PublicLayout } from "../../public-layout";
import { useState } from "react";
import { messages } from "../../i18n/messages";
import { useI18n } from "../../i18n/use-i18n";
import { langOf } from "../../posts/post-route";

function doiHref(doi: string | null): string | null {
  if (!doi) return null;
  const value = doi.trim();
  return /^10\.\d{4,9}\/\S+$/i.test(value) ? `https://doi.org/${encodeURIComponent(value)}` : null;
}

export const Route = createFileRoute("/$lang/publications")({
  loader: ({ params }) => getPublications({ data: { locale: langOf(params.lang) } }),
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.nav.publications} — HsuLab`;
    return {
      meta: [
        { title },
        { name: "description", content: t.meta.publicationsDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: t.meta.publicationsDescription },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: Publications,
});

function Publications() {
  const result = Route.useLoaderData();
  const { t, path } = useI18n();
  const names = t.publications.types;
  const [category, setCategory] = useState("all");

  return (
    <PublicLayout current="publications">
      <div className="inner-meta">{t.publications.meta}</div>
      <h1>{t.nav.publications}</h1>
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>{t.publications.unavailable}</p>
        </output>
      ) : result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>{t.publications.empty}</p>
        </output>
      ) : (
        <>
          <nav aria-label={t.publications.categories} className="output-categories">
            {Object.entries({ all: t.publications.all, ...names }).map(([key, label]) => (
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
                            <summary>{t.publications.readMore}</summary>
                            <div
                              className="public-detail__body"
                              dangerouslySetInnerHTML={{ __html: publication.body }}
                            />
                          </details>
                        )}
                        {publication.posts.length > 0 && (
                          <div className="publication__posts">
                            <p>{t.publications.related}</p>
                            <ul>
                              {publication.posts.map((post) => (
                                <li key={`${post.kind}:${post.slug}`}>
                                  <a
                                    href={path(
                                      `/${post.kind === "news" ? "news" : "blogs"}/${encodeURIComponent(post.slug)}`,
                                    )}
                                  >
                                    {post.title}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {publication.projectUrl && (
                          <a href={publication.projectUrl} rel="noopener noreferrer">
                            {t.publications.projectSite}
                          </a>
                        )}
                      </div>
                      {href && (
                        <a
                          href={href}
                          aria-label={t.home.openDoi.replace("{title}", publication.title)}
                        >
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
