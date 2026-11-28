import { useEffect, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { getPublicSearch } from "@/features/search/server/public-search.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { searchBucket, track } from "@/features/analytics/lib/events";

type Result = Awaited<ReturnType<typeof getPublicSearch>>;
type Kind = "news" | "blog" | "publication" | "page";
const kinds: Kind[] = ["news", "blog", "publication", "page"];

/** Wraps case-insensitive matches of the query so they read at a glance. */
function Highlight({ text, query }: { text: string; query: string }): ReactNode {
  if (!query) return text;
  const lower = text.toLocaleLowerCase();
  const needle = query.toLocaleLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let index = lower.indexOf(needle);
  while (index !== -1 && needle) {
    if (index > from) parts.push(text.slice(from, index));
    parts.push(<mark key={index}>{text.slice(index, index + needle.length)}</mark>);
    from = index + needle.length;
    index = lower.indexOf(needle, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return parts;
}

export function SearchPage({
  result,
  q,
  type,
  page,
}: {
  result: Result;
  q: string;
  type: "all" | Kind;
  page: number;
}) {
  const { t, format, path } = useI18n();
  const base = path("/search");
  const href = (next: { type?: string; page?: number }) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    const nextType = next.type ?? type;
    if (nextType !== "all") params.set("type", nextType);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    const query = params.toString();
    return query ? `${base}?${query}` : base;
  };
  const shown = type === "all" ? kinds : [type];
  const found = result.state === "unavailable" ? null : result.items.length;
  // One event per search (not per results page): its scope and how many results, never
  // the words searched.
  useEffect(() => {
    if (q && found !== null && page === 1)
      track("search", { scope: type, results: searchBucket(found) });
  }, [q, type, page, found]);
  const shortcuts = [
    ["/research", t.nav.research],
    ["/publications", t.nav.publications],
    ["/blogs", t.nav.blogs],
    ["/news", t.nav.news],
    ["/members", t.nav.members],
  ] as const;

  return (
    <PublicLayout>
      <div className="inner-meta">{t.search.meta}</div>
      <h1 className="sr-only">{t.search.title}</h1>
      <search className="search-hero">
        <form action={base} method="get">
          <label htmlFor="site-search" className="search-hero__label">
            {t.search.title}
          </label>
          {type !== "all" && <input type="hidden" name="type" value={type} />}
          <div className="search-hero__field">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle
                cx="10.5"
                cy="10.5"
                r="6.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path d="m16 16 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <input
              id="site-search"
              name="q"
              type="search"
              defaultValue={q}
              maxLength={80}
              placeholder={t.search.placeholder}
              autoComplete="off"
            />
            <button type="submit">{t.search.submit}</button>
          </div>
        </form>
        <nav className="search-types" aria-label={t.search.scope}>
          {(["all", ...kinds] as const).map((entry) => (
            <a
              key={entry}
              href={href({ type: entry })}
              aria-current={type === entry ? "true" : undefined}
            >
              {t.search.types[entry]}
            </a>
          ))}
        </nav>
      </search>

      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>{t.search.unavailable}</p>
        </output>
      ) : !q ? (
        <section className="search-shortcuts" aria-label={t.search.shortcuts}>
          <p>{t.search.prompt}</p>
          <h2>{t.search.shortcuts}</h2>
          <ul>
            {shortcuts.map(([target, label]) => (
              <li key={target}>
                <a href={path(target)}>
                  {label}
                  <span aria-hidden="true">→</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>{format(t.search.noMatch, { q })}</p>
        </output>
      ) : (
        <>
          <p className="search-count" aria-live="polite">
            {format(t.search.results, { n: result.items.length + (result.hasMore ? "+" : "") })}
          </p>
          {shown.map((kind) => {
            const items = result.items.filter((item) => item.kind === kind);
            if (!items.length) return null;
            return (
              <section key={kind} className="search-group" aria-labelledby={`search-group-${kind}`}>
                <h2 id={`search-group-${kind}`}>
                  {t.search.types[kind]}
                  <span>{items.length}</span>
                </h2>
                <ul>
                  {items.map((item) => (
                    <li key={item.id}>
                      <a className="search-result" href={path(item.href)}>
                        <span className={`search-result__kind search-result__kind--${kind}`}>
                          {t.search.types[kind]}
                        </span>
                        <span className="search-result__title">
                          <Highlight text={item.title} query={q} />
                        </span>
                        <span className="search-result__detail">{item.detail}</span>
                      </a>
                    </li>
                  ))}
                </ul>
                {type === "all" && result.moreKinds.includes(kind) && (
                  <a className="search-more" href={href({ type: kind })}>
                    {format(t.search.more, { type: t.search.types[kind] })} →
                  </a>
                )}
              </section>
            );
          })}
          {type !== "all" && (page > 1 || result.hasMore) && (
            <nav className="public-page-links" aria-label={t.search.pages}>
              {page > 1 && <a href={href({ page: page - 1 })}>{t.search.previous}</a>}
              <span>{format(t.search.page, { n: page })}</span>
              {result.hasMore && <a href={href({ page: page + 1 })}>{t.search.next}</a>}
            </nav>
          )}
        </>
      )}
    </PublicLayout>
  );
}
