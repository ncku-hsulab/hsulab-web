import { createFileRoute } from "@tanstack/react-router";
import { getPublicSearch, publicSearchSchema } from "../public-search.functions";
import { PageLinks, SearchForm } from "../public-search-ui";
import { PublicLayout } from "../public-layout";

export const Route = createFileRoute("/news/")({
  validateSearch: publicSearchSchema.pick({ q: true, page: true }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getPublicSearch({ data: { ...deps, type: "news" } }),
  head: ({ match }) => {
    const { q, page } = publicSearchSchema.parse(match.search);
    return {
      meta: [
        { title: "最新消息 — HsuLab" },
        { name: "description", content: "HsuLab 已發布的實驗室消息。" },
        { property: "og:title", content: "最新消息 — HsuLab" },
        { property: "og:description", content: "HsuLab 實驗室最新消息。" },
        { property: "og:type", content: "website" },
        ...(q || page > 1 ? [{ name: "robots", content: "noindex, follow" }] : []),
      ],
    };
  },
  component: News,
});

function News() {
  const result = Route.useLoaderData();
  const { q, page } = Route.useSearch();
  return (
    <PublicLayout current="news">
      <div className="inner-meta">實驗室動態 / NEWS</div>
      <h1>最新消息</h1>
      <SearchForm action="/news" query={q} />
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>消息資料暫時無法讀取，請稍後再試。</p>
        </output>
      ) : result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>{q ? `沒有找到符合「${q}」的消息` : "消息尚未上架"}</p>
        </output>
      ) : (
        <ul className="public-content-list">
          {result.items.map((item) => (
            <li key={item.id}>
              <h2>
                <a href={item.href}>{item.title}</a>
              </h2>
              <p>{item.detail}</p>
            </li>
          ))}
        </ul>
      )}
      {result.state === "ready" && (
        <PageLinks path="/news" query={q} page={page} hasMore={result.hasMore} />
      )}
    </PublicLayout>
  );
}
