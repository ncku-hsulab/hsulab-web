import { useI18n } from "@/shared/i18n/use-i18n";
import type {
  getPublicSeries,
  getPublicSeriesList,
} from "@/features/content/server/public-posts.functions";
import { PublicLayout } from "@/features/site/public-layout";
import { BlogTabs } from "./blog-tabs";

type SeriesList = Awaited<ReturnType<typeof getPublicSeriesList>>;
type Series = Extract<Awaited<ReturnType<typeof getPublicSeries>>, { state: "ready" }>["series"];

const sections = { blog: "/blogs", news: "/news" } as const;
const seriesPath = (slug: string) => `/blogs/series/${encodeURIComponent(slug)}`;

/** All series as a grid of cards; scales to many series without crowding the article list. */
export function SeriesIndexPage({ result }: { result: SeriesList }) {
  const { t, format, path } = useI18n();
  return (
    <PublicLayout current="blogs">
      <header className="blog-head">
        <div className="inner-meta">{t.posts.blogMeta}</div>
        <h1>{t.nav.blogs}</h1>
        <p className="blog-head__count">{t.posts.seriesIndexLede}</p>
      </header>
      <BlogTabs
        searchHref={`${path("/blogs")}#search`}
        categories={result.categories}
        active="series"
        showSeries
        hrefFor={(category) =>
          category ? `${path("/blogs")}?category=${encodeURIComponent(category)}` : path("/blogs")
        }
      />
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>{t.posts.unavailable}</p>
        </output>
      ) : result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>{t.posts.seriesEmpty}</p>
        </output>
      ) : (
        <ul className="series-grid">
          {result.items.map((series) => (
            <li key={series.slug}>
              <a className="series-card reveal" href={path(seriesPath(series.slug))}>
                <span className="series-card__count">
                  <strong>{String(series.count).padStart(2, "0")}</strong>
                  {t.posts.parts}
                </span>
                <h2>{series.title}</h2>
                {series.description && <p className="series-card__lede">{series.description}</p>}
                <ol className="series-card__preview" aria-label={t.posts.seriesContents}>
                  {series.preview.map((title, index) => (
                    <li key={`${index}-${title}`}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      {title}
                    </li>
                  ))}
                </ol>
                {series.latestAt && (
                  <time className="series-card__updated" dateTime={series.latestAt}>
                    {format(t.posts.seriesUpdated, { date: series.latestAt.slice(0, 10) })}
                  </time>
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
    </PublicLayout>
  );
}

/** One series, read in order: numbered parts with a clear first step. */
export function SeriesPage({ series }: { series: Series }) {
  const { t, format, path, locale } = useI18n();
  const first = series.posts[0];
  const postPath = (post: Series["posts"][number]) =>
    path(`${sections[post.kind]}/${encodeURIComponent(post.slug)}`);
  return (
    <PublicLayout current="blogs">
      <header className="blog-head">
        <div className="inner-meta">{t.posts.blogMeta}</div>
        <h1>{t.nav.blogs}</h1>
      </header>
      <BlogTabs
        searchHref={`${path("/blogs")}#search`}
        categories={series.categories}
        active="series"
        showSeries
        hrefFor={(category) =>
          category ? `${path("/blogs")}?category=${encodeURIComponent(category)}` : path("/blogs")
        }
      />
      <header className="series-hero">
        <nav className="article-crumbs" aria-label={t.posts.series}>
          <a href={path("/blogs/series")}>{t.posts.allSeries}</a>
        </nav>
        <p className="inner-meta">
          {t.posts.series} · {format(t.posts.count, { n: series.posts.length })}
        </p>
        <h1>{series.title}</h1>
        {series.description && <p className="series-hero__lede">{series.description}</p>}
        {first && (
          <a className="series-hero__start" href={postPath(first)}>
            {t.posts.startReading}
            <span aria-hidden="true">→</span>
          </a>
        )}
      </header>
      <ol className="series-parts">
        {series.posts.map((post) => (
          <li key={post.id}>
            <a
              href={postPath(post)}
              className="series-part reveal"
              lang={post.locale === "en" ? "en" : "zh-Hant"}
            >
              <span className="series-part__number">{String(post.number).padStart(2, "0")}</span>
              <span className="series-part__main">
                <span className="series-part__title">{post.title}</span>
                <span className="series-part__summary">{post.summary}</span>
                <span className="series-part__meta">
                  {post.publishedAt && (
                    <time dateTime={post.publishedAt}>{post.publishedAt.slice(0, 10)}</time>
                  )}
                  {post.authors.length > 0 && (
                    <span>{post.authors.map((author) => author.name).join(", ")}</span>
                  )}
                  {post.locale !== locale && (
                    <span className="post-lang">{t.site.languageName[post.locale]}</span>
                  )}
                </span>
              </span>
              <span className="series-part__arrow" aria-hidden="true">
                →
              </span>
            </a>
          </li>
        ))}
      </ol>
    </PublicLayout>
  );
}
