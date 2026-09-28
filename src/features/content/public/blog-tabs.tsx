import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/shared/i18n/use-i18n";

/**
 * The blog's one navigation bar: all posts, each category and the series index, with a
 * clear search button on the right. Many categories page sideways: the list snaps under
 * touch and shows arrow buttons when it overflows.
 */
export function BlogTabs({
  categories,
  active,
  showSeries,
  hrefFor,
  onSearch,
  searchHref,
  filtered = false,
}: {
  categories: { slug: string; name: string }[];
  /** "all", a category slug, or "series". */
  active: string;
  showSeries: boolean;
  hrefFor: (category: string) => string;
  /** Opens the floating search panel on list pages. */
  onSearch?: () => void;
  /** Where search lives on pages without the panel. */
  searchHref?: string;
  filtered?: boolean;
}) {
  const { t, path } = useI18n();
  const list = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const update = () =>
      setEdges({
        start: element.scrollLeft > 4,
        end: element.scrollLeft + element.clientWidth < element.scrollWidth - 4,
      });
    update();
    // Keep the current tab in view when arriving on a category.
    element
      .querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ inline: "center", block: "nearest" });
    element.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [categories.length]);

  const page = (direction: 1 | -1) => {
    const element = list.current;
    if (!element) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({
      left: direction * element.clientWidth * 0.8,
      behavior: reduce ? "auto" : "smooth",
    });
  };

  const searchIcon = (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );

  return (
    <div
      className="blog-tabs"
      data-start={edges.start || undefined}
      data-end={edges.end || undefined}
    >
      <div className="blog-tabs__track">
        {edges.start && (
          <button
            type="button"
            className="blog-tabs__page blog-tabs__page--prev"
            aria-label="←"
            onClick={() => page(-1)}
          >
            ←
          </button>
        )}
        <nav ref={list} className="blog-tabs__list" aria-label={t.posts.sections}>
          <a href={hrefFor("")} aria-current={active === "all" ? "page" : undefined}>
            {t.posts.all}
          </a>
          {categories.map((category) => (
            <a
              key={category.slug}
              href={hrefFor(category.slug)}
              aria-current={active === category.slug ? "page" : undefined}
            >
              {category.name}
            </a>
          ))}
          {showSeries && (
            <a
              href={path("/blogs/series")}
              aria-current={active === "series" ? "page" : undefined}
              className="blog-tabs__series"
            >
              {t.posts.series}
            </a>
          )}
        </nav>
        {edges.end && (
          <button
            type="button"
            className="blog-tabs__page blog-tabs__page--next"
            aria-label="→"
            onClick={() => page(1)}
          >
            →
          </button>
        )}
      </div>
      {onSearch ? (
        <button
          type="button"
          className="blog-tabs__search"
          aria-haspopup="dialog"
          onClick={onSearch}
        >
          {searchIcon}
          <span>{t.search.title}</span>
          {filtered && <i aria-hidden="true" />}
        </button>
      ) : (
        <a className="blog-tabs__search" href={searchHref ?? path("/search")}>
          {searchIcon}
          <span>{t.search.title}</span>
        </a>
      )}
    </div>
  );
}
