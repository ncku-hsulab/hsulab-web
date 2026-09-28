import { useId, useState } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { getPublications } from "@/features/publications/server/public-publications.functions";
import { PublicLayout } from "@/features/site/components/public-layout";

type Listing = Awaited<ReturnType<typeof getPublications>>;
type Output = Listing["items"][number];
type Author = Output["authors"][number];

function doiHref(doi: string | null): string | null {
  if (!doi) return null;
  const value = doi.trim();
  return /^10\.\d{4,9}\/\S+$/i.test(value) ? `https://doi.org/${encodeURIComponent(value)}` : null;
}

/** First three authors, lab members emphasised; the rest behind "+N more". */
export function AuthorNames({ authors }: { authors: Author[] }) {
  const { t, format, path } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? authors : authors.slice(0, 3);
  const hidden = authors.length - 3;
  if (!authors.length) return null;
  return (
    <p className="output-authors">
      <span className="sr-only">{t.publications.authorsLabel}: </span>
      {shown.map((author, index) => {
        const name = author.memberId ? (
          <a href={path(`/members/${encodeURIComponent(author.memberId)}`)}>{author.name}</a>
        ) : (
          author.name
        );
        return (
          <span key={`${author.name}-${index}`}>
            {index > 0 && ", "}
            {author.labMember ? <strong title={t.publications.lab}>{name}</strong> : name}
          </span>
        );
      })}
      {hidden > 0 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
          {expanded
            ? t.publications.fewerAuthors
            : format(t.publications.moreAuthors, { n: hidden })}
        </button>
      )}
    </p>
  );
}

function OutputItem({ output }: { output: Output }) {
  const { t, path } = useI18n();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const doi = output.doiVerified ? doiHref(output.doi) : null;
  const hasDetails = Boolean(output.summary || output.body);
  return (
    <li className="output-item" id={`publication-${output.id}`}>
      <p className="output-item__meta">
        <span className="output-type">{t.publications.types[output.type]}</span>
        {output.venue && <span>{output.venue}</span>}
      </p>
      <h3 className="output-item__title">{output.title}</h3>
      <AuthorNames authors={output.authors} />
      {output.progress && (
        <p className="output-progress">
          <span>{t.publications.progress}</span>
          {output.progress}
        </p>
      )}
      {(doi || output.projectUrl || hasDetails) && (
        <div className="output-actions">
          {doi && (
            <a href={doi} target="_blank" rel="noopener noreferrer">
              {t.publications.doi} <span aria-hidden="true">↗</span>
            </a>
          )}
          {output.projectUrl && (
            <a href={output.projectUrl} target="_blank" rel="noopener noreferrer">
              {t.publications.projectSite}
            </a>
          )}
          {hasDetails && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={detailsId}
              onClick={() => setOpen((value) => !value)}
            >
              {t.publications.abstract}
              <span aria-hidden="true" className="output-actions__chevron">
                ▾
              </span>
            </button>
          )}
        </div>
      )}
      {hasDetails && (
        <div id={detailsId} className="output-details" hidden={!open}>
          {output.summary && <p>{output.summary}</p>}
          {output.body && (
            <div
              className="public-detail__body"
              dangerouslySetInnerHTML={{ __html: output.body }}
            />
          )}
        </div>
      )}
      {output.posts.length > 0 && (
        <p className="output-related">
          <span className="output-related__label">{t.publications.related}</span>
          {output.posts.map((post) => (
            <a
              key={`${post.kind}:${post.slug}`}
              href={path(
                `/${post.kind === "news" ? "news" : "blogs"}/${encodeURIComponent(post.slug)}`,
              )}
            >
              {post.title}
              <span aria-hidden="true"> →</span>
            </a>
          ))}
        </p>
      )}
    </li>
  );
}

export function OutputsPage({ result }: { result: Listing }) {
  const { t, format } = useI18n();
  const [type, setType] = useState<"all" | Output["type"]>("all");
  const items = result.items.filter((output) => type === "all" || output.type === type);
  const counts = new Map<string, number>();
  for (const output of result.items) counts.set(output.type, (counts.get(output.type) ?? 0) + 1);
  const years = [...new Set(items.map((output) => output.year))];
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
          <div className="output-filter" role="toolbar" aria-label={t.publications.categories}>
            {(["all", ...Object.keys(t.publications.types)] as const).map((key) => {
              const count = key === "all" ? result.items.length : (counts.get(key) ?? 0);
              if (key !== "all" && !count) return null;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={type === key}
                  onClick={() => setType(key as typeof type)}
                >
                  {key === "all" ? t.publications.all : t.publications.types[key as Output["type"]]}
                  <span>{count}</span>
                </button>
              );
            })}
          </div>
          <p className="sr-only" aria-live="polite">
            {format(t.publications.count, { n: items.length })}
          </p>
          <div className="output-years">
            {years.map((year) => (
              <section key={year} className="output-year" aria-labelledby={`output-year-${year}`}>
                <h2 id={`output-year-${year}`} className="output-year__label">
                  {year}
                </h2>
                <ol className="output-items">
                  {items
                    .filter((output) => output.year === year)
                    .map((output) => (
                      <OutputItem key={output.id} output={output} />
                    ))}
                </ol>
              </section>
            ))}
          </div>
        </>
      )}
    </PublicLayout>
  );
}
