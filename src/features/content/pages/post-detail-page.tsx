import { useI18n } from "@/lib/i18n/use-i18n";
import { bodyParagraphs } from "@/features/content/server/public-detail.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { FloatingOutline, ReadingProgress } from "@/features/content/components/outline";
import { Kind, Post, sections, htmlLang } from "@/features/content/lib/post-view";
import { Authors } from "@/features/content/components/post-authors";
import { EditShortcut } from "@/features/content/components/edit-shortcut";
import { LanguageBadge } from "@/features/content/components/language-badge";
import { SideSection } from "@/features/content/components/side-section";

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
