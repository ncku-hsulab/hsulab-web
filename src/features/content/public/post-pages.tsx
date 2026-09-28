import { useEffect, useState, type ReactNode } from "react";
import { useI18n } from "@/shared/i18n/use-i18n";
import { localeLabel, type SiteLocale } from "@/shared/i18n/locales";
import { Monogram } from "@/features/members/public/member-pages";
import { bodyParagraphs } from "@/features/content/server/public-detail.functions";
import type {
  getPublicPost,
  getPublicPosts,
} from "@/features/content/server/public-posts.functions";
import { getPublicAuthStatus } from "@/features/auth/public-auth.functions";
import { PublicLayout } from "@/features/site/public-layout";
import { BlogTabs } from "./blog-tabs";
import { FloatingFilter } from "./floating-filter";
import { FloatingOutline, ReadingProgress } from "./outline";

type Kind = "blog" | "news";
type Listing = Extract<Awaited<ReturnType<typeof getPublicPosts>>, { state: "ready" }>;
type ListItem = Listing["items"][number];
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

/** Overlapping initials and the names, linked when the member has a public page. */
function Authors({ authors, compact = false }: { authors: Post["authors"]; compact?: boolean }) {
  const { path } = useI18n();
  if (!authors.length) return null;
  return (
    <span className={compact ? "post-authors post-authors--compact" : "post-authors"}>
      <span className="post-authors__faces" aria-hidden="true">
        {authors.slice(0, 3).map((author, index) => (
          <Monogram
            key={`${author.name}-${index}`}
            name={author.name}
            size="sm"
            tip={author.name}
            src={author.avatarUrl}
          />
        ))}
      </span>
      <span className={compact ? "sr-only" : "post-authors__names"}>
        {authors.map((author, index) => (
          <span key={`${author.name}-${index}`}>
            {index > 0 && ", "}
            {author.memberId && !compact ? (
              <a href={path(`/members/${encodeURIComponent(author.memberId)}`)}>{author.name}</a>
            ) : (
              author.name
            )}
          </span>
        ))}
      </span>
    </span>
  );
}

/** For administrators only: a shortcut into the workspace editor for this post. */
function EditShortcut({ kind, id }: { kind: Kind; id: string }) {
  const { t } = useI18n();
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    void getPublicAuthStatus()
      .then((status) => {
        if (active) setAllowed(status.canEditContent);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  if (!allowed) return null;
  return (
    <a
      className="edit-shortcut"
      href={`/workspace/content?kind=${kind}&id=${encodeURIComponent(id)}`}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path
          d="M4 13.5V16h2.5l7.4-7.4-2.5-2.5L4 13.5Zm11.8-6.8a.7.7 0 0 0 0-1l-1.5-1.5a.7.7 0 0 0-1 0l-1.2 1.2 2.5 2.5 1.2-1.2Z"
          fill="currentColor"
        />
      </svg>
      {t.posts.edit}
    </a>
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

function PostCard({
  post,
  kind,
  featured = false,
}: {
  post: ListItem;
  kind: Kind;
  featured?: boolean;
}) {
  const { t, path } = useI18n();
  const href = path(`${sections[kind]}/${encodeURIComponent(post.slug)}`);
  return (
    <article
      className={featured ? "post-card post-card--featured reveal" : "post-card reveal"}
      lang={htmlLang(post.locale)}
    >
      <div className="post-card__body">
        <p className="post-card__meta">
          {featured && <span className="post-card__flag">{t.posts.latest}</span>}
          {post.publishedAt && (
            <time dateTime={post.publishedAt}>{post.publishedAt.slice(0, 10)}</time>
          )}
          {post.category && <span>{post.category.name}</span>}
          <LanguageBadge locale={post.locale} />
        </p>
        <h2>
          <a href={href}>{post.title}</a>
        </h2>
        <p className="post-card__summary">{post.summary}</p>
        {post.series && (
          <a
            className="post-card__series"
            href={path(`/blogs/series/${encodeURIComponent(post.series.slug)}`)}
          >
            {post.series.title}
            {post.series.position ? ` · ${String(post.series.position).padStart(2, "0")}` : ""}
          </a>
        )}
        <div className="post-card__foot">
          <Authors authors={post.authors} compact />
          <span className="post-card__arrow" aria-hidden="true">
            →
          </span>
        </div>
      </div>
    </article>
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
  const ready = result.state === "ready" ? result : null;
  const filtered = Boolean(filters.category || filters.tag || filters.q);
  const items = ready?.items ?? [];
  const showFeatured = !filtered && filters.page === 1 && items.length > 0;
  const featured = showFeatured ? items[0] : undefined;
  const rest = showFeatured ? items.slice(1) : items;
  const [searchOpen, setSearchOpen] = useState(false);
  // Search buttons elsewhere link here with #search to open the panel.
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- read the hash after hydration
    if (window.location.hash === "#search") setSearchOpen(true);
  }, []);
  return (
    <PublicLayout current={kind === "blog" ? "blogs" : "news"}>
      <header className="blog-head">
        <div className="inner-meta">{kind === "blog" ? t.posts.blogMeta : t.posts.newsMeta}</div>
        <h1>{kind === "blog" ? t.nav.blogs : t.nav.news}</h1>
        {ready && <p className="blog-head__count">{format(t.posts.count, { n: ready.total })}</p>}
      </header>
      {ready && (
        <BlogTabs
          categories={ready.categories}
          active={filters.category || "all"}
          showSeries={kind === "blog" && ready.series.length > 0}
          hrefFor={(category) => listHref(base, { category })}
          onSearch={() => setSearchOpen(true)}
          filtered={Boolean(filters.q || filters.tag)}
        />
      )}
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>{t.posts.unavailable}</p>
        </output>
      ) : (
        <>
          {(filters.tag || filters.q) && (
            <p className="post-filter-state">
              {filters.tag && <span className="post-tag">#{filters.tag}</span>}
              {filters.q && <span>“{filters.q}”</span>}
              <span>{format(t.posts.count, { n: ready?.total ?? 0 })}</span>
              <a href={listHref(base, { category: filters.category })}>{t.posts.clearFilters}</a>
            </p>
          )}
          {ready && (
            <FloatingFilter
              base={base}
              categories={ready.categories}
              current={{ category: filters.category, tag: filters.tag }}
              query={filters.q}
              total={ready.total}
              seriesHref={kind === "blog" && ready.series.length ? path("/blogs/series") : null}
              hrefFor={(next) => listHref(base, next)}
              open={searchOpen}
              onOpenChange={setSearchOpen}
            />
          )}
          {items.length === 0 ? (
            <output className="inner-empty">
              <span aria-hidden="true">○</span>
              <p>
                {filtered
                  ? t.posts.noMatch
                  : kind === "blog"
                    ? t.posts.emptyBlog
                    : t.posts.emptyNews}
              </p>
            </output>
          ) : (
            <>
              {featured && <PostCard post={featured} kind={kind} featured />}
              {rest.length > 0 && (
                <div className="post-grid">
                  {rest.map((post) => (
                    <PostCard key={post.id} post={post} kind={kind} />
                  ))}
                </div>
              )}
            </>
          )}
          {(filters.page > 1 || ready?.hasMore) && (
            <nav className="public-page-links" aria-label={t.search.pages}>
              {filters.page > 1 && (
                <a href={listHref(base, { ...filters, page: filters.page - 1 })}>
                  {t.search.previous}
                </a>
              )}
              <span>{format(t.search.page, { n: filters.page })}</span>
              {ready?.hasMore && (
                <a href={listHref(base, { ...filters, page: filters.page + 1 })}>{t.search.next}</a>
              )}
            </nav>
          )}
        </>
      )}
    </PublicLayout>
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
      <ReadingProgress target=".article" />
      <article className="article">
        <header className="article-head">
          <div className="article-head__top">
            <nav className="article-crumbs" aria-label={section}>
              <a href={base}>{section}</a>
              {post.category && (
                <>
                  <span aria-hidden="true">/</span>
                  <a href={`${base}?category=${encodeURIComponent(post.category.slug)}`}>
                    {post.category.name}
                  </a>
                </>
              )}
            </nav>
            <EditShortcut kind={kind} id={post.id} />
          </div>
          <div lang={htmlLang(post.locale)}>
            <h1>{post.title}</h1>
            {post.summary && <p className="article-head__lede">{post.summary}</p>}
          </div>
          <div className="article-head__meta">
            <Authors authors={post.authors} />
            <span className="article-head__facts">
              {post.publishedAt && (
                <time dateTime={post.publishedAt}>{post.publishedAt.slice(0, 10)}</time>
              )}
              <span>{format(t.posts.readTime, { n: post.readingMinutes })}</span>
              <LanguageBadge locale={post.locale} />
            </span>
          </div>
          {post.locale !== locale && (
            <p className="article-note" role="note">
              {format(t.site.onlyIn, { language: t.site.languageName[post.locale] })}
            </p>
          )}
          {post.series && seriesIndex >= 0 && (
            <div className="series-bar">
              <a
                className="series-bar__title"
                href={path(`/blogs/series/${encodeURIComponent(post.series.slug)}`)}
              >
                <span>{t.posts.series}</span>
                {post.series.title}
              </a>
              <span className="series-bar__count">
                {format(t.posts.partOf, { n: seriesIndex + 1, total: post.series.posts.length })}
              </span>
              <span className="series-bar__nav">
                {previous ? (
                  <a
                    href={seriesHref(previous)}
                    rel="prev"
                    aria-label={`${t.posts.previous}: ${previous.title}`}
                  >
                    ←
                  </a>
                ) : (
                  <span aria-hidden="true">←</span>
                )}
                {next ? (
                  <a
                    href={seriesHref(next)}
                    rel="next"
                    aria-label={`${t.posts.next}: ${next.title}`}
                  >
                    →
                  </a>
                ) : (
                  <span aria-hidden="true">→</span>
                )}
              </span>
            </div>
          )}
        </header>

        <div className="article-layout">
          <div className="article-main" lang={htmlLang(post.locale)}>
            <div className="public-detail__body article-body">
              {post.bodyFormat === "RICH_HTML" ? (
                <div dangerouslySetInnerHTML={{ __html: post.body }} />
              ) : (
                bodyParagraphs(post.body).map((paragraph, index) => <p key={index}>{paragraph}</p>)
              )}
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
                      <a
                        href={path(
                          `/publications#publication-${encodeURIComponent(publication.id)}`,
                        )}
                      >
                        {publication.title}
                      </a>
                      <small>{publication.venue}</small>
                    </li>
                  ))}
                </ul>
              </SideSection>
            )}
          </div>
        </div>
      </article>
      <FloatingOutline outline={post.outline} />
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
