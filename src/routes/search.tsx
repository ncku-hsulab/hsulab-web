import { createFileRoute } from "@tanstack/react-router";
import { getPublicSearch, publicSearchSchema } from "../public-search.functions";
import { PageLinks, SearchForm } from "../public-search-ui";
import { PublicLayout } from "../public-layout";
import { UiSelect } from "../ui-select";
import { useState } from "react";

const typeNames = {
  all: "全部",
  news: "最新消息",
  blog: "部落格",
  publication: "出版品",
  page: "公開頁面",
} as const;

export const Route = createFileRoute("/search")({
  validateSearch: publicSearchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getPublicSearch({ data: deps }),
  head: () => ({
    meta: [
      { title: "搜尋 — HsuLab" },
      { name: "description", content: "搜尋 HsuLab 的公開消息、文章、出版品與頁面。" },
      { name: "robots", content: "noindex, follow" },
    ],
  }),
  component: Search,
});

function Search() {
  const { type } = Route.useSearch();
  return <SearchContent key={type} />;
}

function SearchContent() {
  const { q, type, page } = Route.useSearch();
  const [selectedType, setSelectedType] = useState<string>(type);
  const result = Route.useLoaderData();
  const kinds = type === "all" ? (["news", "blog", "publication", "page"] as const) : [type];

  return (
    <PublicLayout>
      <div className="inner-meta">公開內容 / SEARCH</div>
      <h1>搜尋</h1>
      <SearchForm action="/search" query={q}>
        <UiSelect
          name="type"
          value={selectedType}
          onValueChange={setSelectedType}
          aria-label="搜尋範圍"
          options={Object.entries(typeNames).map(([value, label]) => ({ value, label }))}
        />
      </SearchForm>
      {result.state === "unavailable" ? (
        <output className="public-search-status">搜尋暫時無法使用，請稍後再試。</output>
      ) : !q ? (
        <output className="public-search-status">輸入關鍵字搜尋公開內容。</output>
      ) : result.items.length === 0 ? (
        <output className="public-search-status">沒有找到符合「{q}」的公開內容。</output>
      ) : (
        <>
          {kinds.map((kind) => {
            const items = result.items.filter((item) => item.kind === kind);
            if (items.length === 0) return null;
            return (
              <section key={kind} className="public-search-group" aria-label={typeNames[kind]}>
                <h2>{typeNames[kind]}</h2>
                <ul className="public-content-list">
                  {items.map((item) => (
                    <li key={item.id}>
                      <h3>
                        <a href={item.href}>{item.title}</a>
                      </h3>
                      <p>{item.detail}</p>
                    </li>
                  ))}
                </ul>
                {type === "all" && result.moreKinds.includes(kind) && (
                  <a
                    className="public-search-more"
                    href={`/search?q=${encodeURIComponent(q)}&type=${kind}`}
                  >
                    查看更多{typeNames[kind]}
                  </a>
                )}
              </section>
            );
          })}
          {type !== "all" && (
            <PageLinks path="/search" query={q} page={page} hasMore={result.hasMore} type={type} />
          )}
        </>
      )}
    </PublicLayout>
  );
}
