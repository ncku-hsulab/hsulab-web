import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import type { getPublicPosts } from "@/features/content/server/public-posts.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { BlogTabs } from "@/features/content/components/blog-tabs";
import { FloatingFilter } from "@/features/content/components/floating-filter";
import { Kind, PostFilters, sections, listHref } from "@/features/content/lib/post-view";
import { PostCard } from "@/features/content/components/post-card";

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
