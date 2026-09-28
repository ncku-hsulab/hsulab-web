import { useI18n } from "@/lib/i18n/use-i18n";
import type { getPublicSeriesList } from "@/features/content/server/public-posts.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { BlogTabs } from "@/features/content/components/blog-tabs";

type SeriesList = Awaited<ReturnType<typeof getPublicSeriesList>>;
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
