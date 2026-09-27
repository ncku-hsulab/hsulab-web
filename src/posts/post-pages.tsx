import type { ReactNode } from "react";
import { useI18n } from "../i18n/use-i18n";
import { localeLabel, type SiteLocale } from "../i18n/locales";
import { bodyParagraphs } from "../public-detail.functions";
import type { getPublicPost, getPublicPosts } from "../public-posts.functions";
import { PublicLayout } from "../public-layout";

type Kind = "blog" | "news";
type Listing = Extract<Awaited<ReturnType<typeof getPublicPosts>>, { state: "ready" }>;
type Post = Extract<Awaited<ReturnType<typeof getPublicPost>>, { state: "ready" }>["post"];
export type PostFilters = {
  q: string;
  category: string;
  series: string;
  tag: string;
  page: number;
};

const sections = { blog: "/blogs", news: "/news" } as const;
const htmlLang = (locale: SiteLocale) => (locale === "en" ? "en" : "zh-Hant");

function listHref(base: string, filters: Partial<PostFilters>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (value && !(key === "page" && value === 1)) params.set(key, String(value));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

function Byline({ authors }: { authors: Post["authors"] }) {
  const { t, path } = useI18n();
  if (!authors.length) return null;
  return (
    <p className="post-byline">
      <span className="post-byline__label">{t.posts.by}</span>
      {authors.map((author, index) => (
        <span key={`${author.name}-${index}`}>
          {index > 0 && <span aria-hidden="true">, </span>}
          {author.memberId ? (
            <a href={path(`/members/${encodeURIComponent(author.memberId)}`)}>{author.name}</a>
          ) : (
            author.name
          )}
        </span>
      ))}
    </p>
  );
}

function LanguageBadge({ locale }: { locale: SiteLocale }) {
  const { locale: current } = useI18n();
  if (locale === current) return null;
  return (
    <span className="post-lang" lang={htmlLang(locale)}>
      {localeLabel[locale].name}
    </span>
  );
}

export function PostListPage({
  kind,
  result,
  filters,
}: {
  kind: Kind;
  result: Awaited<ReturnType<typeof getPublicPosts>>;
  filters: PostFilters;
}) {
  const { t, format, path } = useI18n();
  const base = path(sections[kind]);
  const filtered = Boolean(filters.category || filters.series || filters.tag || filters.q);
  const title = kind === "blog" ? t.nav.blogs : t.nav.news;
  return (
    <PublicLayout current={kind === "blog" ? "blogs" : "news"}>
      <div className="inner-meta">{kind === "blog" ? t.posts.blogMeta : t.posts.newsMeta}</div>
      <h1>{title}</h1>
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>{t.posts.unavailable}</p>
        </output>
      ) : (
        <ListBody
          kind={kind}
          result={result}
          filters={filters}
          base={base}
          filtered={filtered}
          countLabel={format(t.posts.count, { n: result.total })}
        />
      )}
    </PublicLayout>
  );
}

function ListBody({
  kind,
  result,
  filters,
  base,
  filtered,
  countLabel,
}: {
  kind: Kind;
  result: Listing & { state: "ready" };
  filters: PostFilters;
  base: string;
  filtered: boolean;
  countLabel: string;
}) {
  const { t, format, path } = useI18n();
  const keep = { q: filters.q };
  return (
    <>
      <div className="post-filters">
        {result.categories.length > 0 && (
          <nav className="post-chips" aria-label={t.posts.categories}>
            <a
              href={listHref(base, keep)}
              aria-current={!filters.category && !filters.series ? "true" : undefined}
            >
              {t.posts.all}
            </a>
            {result.categories.map((category) => (
              <a
                key={category.slug}
                href={listHref(base, { ...keep, category: category.slug })}
                aria-current={filters.category === category.slug ? "true" : undefined}
              >
                {category.name}
              </a>
            ))}
          </nav>
        )}
        {result.series.length > 0 && (
          <nav className="post-chips post-chips--series" aria-label={t.posts.series}>
            <span className="post-chips__label">{t.posts.series}</span>
            {result.series.map((series) => (
              <a
                key={series.slug}
                href={listHref(base, { ...keep, series: series.slug })}
                aria-current={filters.series === series.slug ? "true" : undefined}
              >
                {series.title}
              </a>
            ))}
          </nav>
        )}
        <search>
          <form className="post-search" action={base} method="get">
            <label htmlFor={`post-search-${kind}`} className="sr-only">
              {t.search.label}
            </label>
            {filters.category && <input type="hidden" name="category" value={filters.category} />}
            {filters.series && <input type="hidden" name="series" value={filters.series} />}
            {filters.tag && <input type="hidden" name="tag" value={filters.tag} />}
            <input
              id={`post-search-${kind}`}
              name="q"
              type="search"
              defaultValue={filters.q}
              maxLength={80}
              placeholder={t.search.placeholder}
            />
            <button type="submit">{t.search.submit}</button>
          </form>
        </search>
      </div>

      {(filters.tag || filtered) && (
        <p className="post-filter-state">
          <span>{countLabel}</span>
          {filters.tag && <span className="post-tag">#{filters.tag}</span>}
          <a href={base}>{t.posts.clearFilters}</a>
        </p>
      )}

      {result.activeSeries && (
        <header className="post-series-head">
          <span className="inner-meta">{t.posts.series}</span>
          <h2>{result.activeSeries.title}</h2>
          {result.activeSeries.description && <p>{result.activeSeries.description}</p>}
        </header>
      )}

      {result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>
            {filtered ? t.posts.noMatch : kind === "blog" ? t.posts.emptyBlog : t.posts.emptyNews}
          </p>
        </output>
      ) : (
        <ol className="post-list">
          {result.items.map((post) => (
            <li key={post.id}>
              <article className="post-row" lang={htmlLang(post.locale)}>
                <div className="post-row__aside">
                  {post.publishedAt && (
                    <time dateTime={post.publishedAt}>{post.publishedAt.slice(0, 10)}</time>
                  )}
                  <LanguageBadge locale={post.locale} />
                </div>
                <div className="post-row__main">
                  {(post.category || post.series) && (
                    <p className="post-row__kicker">
                      {post.category && (
                        <a href={listHref(base, { category: post.category.slug })}>
                          {post.category.name}
                        </a>
                      )}
                      {post.series && (
                        <a href={listHref(base, { series: post.series.slug })}>
                          {post.series.title}
                          {post.series.position
                            ? ` · ${format(t.posts.seriesPart, { n: post.series.position })}`
                            : ""}
                        </a>
                      )}
                    </p>
                  )}
                  <h2>
                    <a href={path(`${sections[kind]}/${encodeURIComponent(post.slug)}`)}>
                      {post.title}
                    </a>
                  </h2>
                  <p className="post-row__summary">{post.summary}</p>
                  <Byline authors={post.authors} />
                  {post.tags.length > 0 && (
                    <ul className="post-tags" aria-label={t.posts.tags}>
                      {post.tags.map((tag) => (
                        <li key={tag}>
                          <a href={listHref(base, { tag })}>#{tag}</a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            </li>
          ))}
        </ol>
      )}

      {(filters.page > 1 || result.hasMore) && (
        <nav className="public-page-links" aria-label={t.search.pages}>
          {filters.page > 1 && (
            <a href={listHref(base, { ...filters, page: filters.page - 1 })}>{t.search.previous}</a>
          )}
          <span>{format(t.search.page, { n: filters.page })}</span>
          {result.hasMore && (
            <a href={listHref(base, { ...filters, page: filters.page + 1 })}>{t.search.next}</a>
          )}
        </nav>
      )}
    </>
  );
}

export function PostDetailPage({ kind, post }: { kind: Kind; post: Post }) {
  const { t, format, path, locale } = useI18n();
  const base = path(sections[kind]);
  const section = kind === "blog" ? t.nav.blogs : t.nav.news;
  const seriesIndex = post.series?.posts.findIndex((entry) => entry.current) ?? -1;
  const previous = post.series && seriesIndex > 0 ? post.series.posts[seriesIndex - 1] : null;
  const next =
    post.series && seriesIndex >= 0 ? (post.series.posts[seriesIndex + 1] ?? null) : null;
  const seriesHref = (entry: { kind: Kind; slug: string }) =>
    path(`${sections[entry.kind]}/${encodeURIComponent(entry.slug)}`);

  return (
    <PublicLayout current={kind === "blog" ? "blogs" : "news"}>
      <a className="public-detail__back" href={base}>
        {format(t.posts.back, { section })}
      </a>
      <article className="public-detail post-detail">
        <p className="post-detail__meta">
          {post.category ? (
            <a href={`${base}?category=${encodeURIComponent(post.category.slug)}`}>
              {post.category.name}
            </a>
          ) : (
            <span>{kind === "blog" ? t.posts.blogMeta : t.posts.newsMeta}</span>
          )}
          {post.publishedAt && (
            <time dateTime={post.publishedAt}>{post.publishedAt.slice(0, 10)}</time>
          )}
        </p>
        {post.locale !== locale && (
          <p className="post-detail__notice" role="note">
            {format(t.site.onlyIn, { language: t.site.languageName[post.locale] })}
          </p>
        )}
        <div lang={htmlLang(post.locale)}>
          <h1>{post.title}</h1>
          {post.summary && <p className="post-detail__lede">{post.summary}</p>}
          <Byline authors={post.authors} />
          {post.series && (
            <p className="post-detail__series-pill">
              <a href={`${base}?series=${encodeURIComponent(post.series.slug)}`}>
                {post.series.title}
              </a>
              {seriesIndex >= 0 && (
                <span>
                  {seriesIndex + 1} / {post.series.posts.length}
                </span>
              )}
            </p>
          )}
          <div className="public-detail__body">
            {post.bodyFormat === "RICH_HTML" ? (
              <div dangerouslySetInnerHTML={{ __html: post.body }} />
            ) : (
              bodyParagraphs(post.body).map((paragraph, index) => <p key={index}>{paragraph}</p>)
            )}
          </div>
        </div>

        {post.tags.length > 0 && (
          <ul className="post-tags post-tags--detail" aria-label={t.posts.tags}>
            {post.tags.map((tag) => (
              <li key={tag}>
                <a href={`${base}?tag=${encodeURIComponent(tag)}`}>#{tag}</a>
              </li>
            ))}
          </ul>
        )}

        {post.series && post.series.posts.length > 1 && (
          <SideSection title={t.posts.seriesContents} kicker={post.series.title}>
            <ol className="post-series-list">
              {post.series.posts.map((entry, index) => (
                <li
                  key={`${entry.kind}:${entry.slug}`}
                  aria-current={entry.current ? "page" : undefined}
                >
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  {entry.current ? (
                    <strong>{entry.title}</strong>
                  ) : (
                    <a href={seriesHref(entry)}>{entry.title}</a>
                  )}
                </li>
              ))}
            </ol>
            {(previous || next) && (
              <nav className="post-series-nav" aria-label={t.posts.seriesContents}>
                {previous ? (
                  <a href={seriesHref(previous)} rel="prev">
                    <small>← {t.posts.previous}</small>
                    {previous.title}
                  </a>
                ) : (
                  <span />
                )}
                {next && (
                  <a href={seriesHref(next)} rel="next" className="post-series-nav__next">
                    <small>{t.posts.next} →</small>
                    {next.title}
                  </a>
                )}
              </nav>
            )}
          </SideSection>
        )}

        {post.publications.length > 0 && (
          <SideSection title={t.posts.relatedOutputs}>
            <ul className="post-related">
              {post.publications.map((publication) => (
                <li key={publication.id}>
                  <span>
                    {publication.year} · {t.publications.types[publication.type]}
                  </span>
                  <a href={path(`/publications#publication-${encodeURIComponent(publication.id)}`)}>
                    {publication.title}
                  </a>
                  <small>{publication.venue}</small>
                </li>
              ))}
            </ul>
          </SideSection>
        )}
      </article>
    </PublicLayout>
  );
}

function SideSection({
  title,
  kicker,
  children,
}: {
  title: string;
  kicker?: string;
  children: ReactNode;
}) {
  return (
    <section className="post-aside">
      <h2>
        {kicker && <span>{kicker}</span>}
        {title}
      </h2>
      {children}
    </section>
  );
}
