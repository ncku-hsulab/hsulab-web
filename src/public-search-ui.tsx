import type { ReactNode } from "react";

export function SearchForm({
  action,
  query,
  children,
}: Readonly<{ action: string; query: string; children?: ReactNode }>) {
  return (
    <search>
      <form className="public-search-form" action={action} method="get">
        <label htmlFor={`search-${action.replace("/", "")}`}>搜尋公開內容</label>
        <div>
          <input
            id={`search-${action.replace("/", "")}`}
            name="q"
            type="search"
            defaultValue={query}
            maxLength={80}
            placeholder="輸入關鍵字"
          />
          {children}
          <button type="submit">搜尋</button>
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
  const href = (target: number) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (type) params.set("type", type);
    params.set("page", String(target));
    return `${path}?${params}`;
  };
  if (page === 1 && !hasMore) return null;
  return (
    <nav className="public-page-links" aria-label="搜尋結果分頁">
      {page > 1 && <a href={href(page - 1)}>上一頁</a>}
      <span>第 {page} 頁</span>
      {hasMore && <a href={href(page + 1)}>下一頁</a>}
    </nav>
  );
}
