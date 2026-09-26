import { createFileRoute } from "@tanstack/react-router";
import { getPublicSearch, publicSearchSchema } from "../public-search.functions";
import { PageLinks, SearchForm } from "../public-search-ui";
import { PublicLayout } from "../public-layout";

export const Route = createFileRoute("/blogs/")({
  validateSearch: publicSearchSchema.pick({ q: true, page: true }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getPublicSearch({ data: { ...deps, type: "blog" } }),
  head: ({ match }) => {
    const { q, page } = publicSearchSchema.parse(match.search);
    return {
      meta: [
        { title: "部落格 — HsuLab" },
        { name: "description", content: "HsuLab 已發布的部落格文章。" },
        { property: "og:title", content: "部落格 — HsuLab" },
        { property: "og:description", content: "HsuLab 已發布的部落格文章。" },
        { property: "og:type", content: "website" },
        ...(q || page > 1 ? [{ name: "robots", content: "noindex, follow" }] : []),
      ],
    };
  },
  component: Blogs,
});

function Blogs() {
  const result = Route.useLoaderData();
  const { q, page } = Route.useSearch();
  return (
    <PublicLayout current="blogs">
      <div className="inner-meta">BLOG / HSULAB</div>
      <h1>部落格</h1>
      <SearchForm action="/blogs" query={q} />
      {result.state === "unavailable" ? (
        <output className="inner-empty">
          <span aria-hidden="true">!</span>
          <p>文章資料暫時無法讀取，請稍後再試。</p>
        </output>
      ) : result.items.length === 0 ? (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>{q ? `沒有找到符合「${q}」的文章` : "文章尚未上架"}</p>
        </output>
      ) : (
        <ul className="public-content-list">
          {result.items.map((post) => (
            <li key={post.id}>
              <h2>
                <a href={post.href}>{post.title}</a>
              </h2>
              <p>{post.detail}</p>
            </li>
          ))}
        </ul>
      )}
      {result.state === "ready" && (
        <PageLinks path="/blogs" query={q} page={page} hasMore={result.hasMore} />
      )}
    </PublicLayout>
  );
}
