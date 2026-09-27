import { useState } from "react";
import { useI18n } from "../i18n/use-i18n";

/**
 * The blog's one navigation bar: all posts, each category and the series index, with search.
 * It sticks under the page header so switching views never needs a scroll back up.
 */
export function BlogTabs({
  base,
  categories,
  active,
  showSeries,
  query = "",
  hrefFor,
}: {
  base: string;
  categories: { slug: string; name: string }[];
  /** "all", a category slug, or "series". */
  active: string;
  showSeries: boolean;
  query?: string;
  hrefFor: (category: string) => string;
}) {
  const { t, path } = useI18n();
  const [searching, setSearching] = useState(Boolean(query));
  return (
    <div className="blog-tabs" data-searching={searching ? "true" : undefined}>
      <nav className="blog-tabs__list" aria-label={t.posts.sections}>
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
      <search className="blog-tabs__search">
        <form action={base} method="get">
          <label htmlFor="blog-search" className="sr-only">
            {t.search.label}
          </label>
          <input
            id="blog-search"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={80}
            placeholder={t.search.placeholder}
            tabIndex={searching ? 0 : -1}
          />
          <button
            type={searching ? "submit" : "button"}
            aria-label={t.search.submit}
            aria-expanded={searching}
            onClick={(event) => {
              if (searching) return;
              event.preventDefault();
              setSearching(true);
              requestAnimationFrame(() => document.getElementById("blog-search")?.focus());
            }}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle
                cx="8.5"
                cy="8.5"
                r="5.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </form>
      </search>
    </div>
  );
}
