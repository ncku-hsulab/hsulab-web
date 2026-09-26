import { createFileRoute, notFound } from "@tanstack/react-router";
import { bodyParagraphs, getPublicDetail } from "../public-detail.functions";
import { PublicLayout } from "../public-layout";
import detailCss from "../public-detail.css?url";

export const Route = createFileRoute("/news/$slug")({
  loader: async ({ params }) => {
    const result = await getPublicDetail({ data: { kind: "news", slug: params.slug } });
    if (result.state === "not-found" || result.state === "login") throw notFound();
    if (result.state === "unavailable") throw new Error("Public detail unavailable");
    return result.item;
  },
  head: ({ loaderData }) => {
    const item = loaderData;
    const title = item ? `${item.title} — HsuLab` : "最新消息 — HsuLab";
    const description = item?.description ?? "消息資料暫時無法讀取。";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        ...(item?.canonicalUrl ? [{ property: "og:url", content: item.canonicalUrl }] : []),
        ...(item ? [] : [{ name: "robots", content: "noindex" }]),
      ],
      links: [
        { rel: "stylesheet", href: detailCss },
        ...(item?.canonicalUrl ? [{ rel: "canonical", href: item.canonicalUrl }] : []),
      ],
    };
  },
  errorComponent: () => (
    <PublicLayout current="news">
      <output>消息資料暫時無法讀取，請稍後再試。</output>
    </PublicLayout>
  ),
  component: NewsDetail,
});

function NewsDetail() {
  const item = Route.useLoaderData();
  return (
    <PublicLayout current="news">
      <a className="public-detail__back" href="/news">
        ← 最新消息
      </a>
      <article className="public-detail">
        <div className="inner-meta">實驗室動態 / NEWS</div>
        <h1>{item.title}</h1>
        {item.publishedAt && (
          <time dateTime={item.publishedAt}>{item.publishedAt.slice(0, 10)}</time>
        )}
        <div className="public-detail__body">
          {item.bodyFormat === "RICH_HTML" ? (
            <div dangerouslySetInnerHTML={{ __html: item.body }} />
          ) : (
            bodyParagraphs(item.body).map((paragraph, index) => <p key={index}>{paragraph}</p>)
          )}
        </div>
      </article>
    </PublicLayout>
  );
}
