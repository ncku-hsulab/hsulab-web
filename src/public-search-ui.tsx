import { useI18n } from "./i18n/use-i18n";
import type { ReactNode } from "react";

export function SearchForm({
  action,
  query,
  children,
}: Readonly<{ action: string; query: string; children?: ReactNode }>) {
  const { t } = useI18n();
  return (
    <search>
      <form className="public-search-form" action={action} method="get">
        <label htmlFor={`search-${action.replace("/", "")}`}>{t.search.label}</label>
        <div>
          <input
            id={`search-${action.replace("/", "")}`}
            name="q"
            type="search"
            defaultValue={query}
            maxLength={80}
            placeholder={t.search.placeholder}
          />
          {children}
          <button type="submit">{t.search.submit}</button>
        </div>
      </form>
    </search>
  );
}

export function PageLinks({
  path,
  query,
  page,
  hasMore,
  type,
}: Readonly<{
  path: string;
  query: string;
  page: number;
  hasMore: boolean;
  type?: string;
}>) {
  const { t, format } = useI18n();
  const href = (target: number) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (type) params.set("type", type);
    params.set("page", String(target));
    return `${path}?${params}`;
  };
  if (page === 1 && !hasMore) return null;
  return (
    <nav className="public-page-links" aria-label={t.search.pages}>
      {page > 1 && <a href={href(page - 1)}>{t.search.previous}</a>}
      <span>{format(t.search.page, { n: page })}</span>
      {hasMore && <a href={href(page + 1)}>{t.search.next}</a>}
    </nav>
  );
}
