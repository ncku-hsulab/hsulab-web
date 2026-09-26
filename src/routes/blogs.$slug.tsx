import { createFileRoute, notFound } from "@tanstack/react-router";
import { bodyParagraphs, getPublicDetail } from "../public-detail.functions";
import { PublicLayout } from "../public-layout";
import { jsonLd } from "../structured-data";
import detailCss from "../public-detail.css?url";

export const Route = createFileRoute("/blogs/$slug")({
  loader: async ({ params }) => {
    const result = await getPublicDetail({ data: { kind: "blog", slug: params.slug } });
    if (result.state === "not-found" || result.state === "login") throw notFound();
    if (result.state === "unavailable") throw new Error("Public detail unavailable");
    return result.item;
  },
  head: ({ loaderData }) => {
    const item = loaderData;
    const title = item ? `${item.title} — HsuLab` : "部落格 — HsuLab";
    const description = item?.description ?? "文章資料暫時無法讀取。";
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
      scripts: item
        ? [
            {
              type: "application/ld+json",
              children: jsonLd({
                "@context": "https://schema.org",
                "@type": "BlogPosting",
                headline: item.title,
                description: item.description,
                ...(item.publishedAt ? { datePublished: item.publishedAt } : {}),
                ...(item.canonicalUrl ? { url: item.canonicalUrl } : {}),
              }),
            },
          ]
        : [],
    };
  },
  errorComponent: () => (
    <PublicLayout current="blogs">
      <output>文章資料暫時無法讀取，請稍後再試。</output>
    </PublicLayout>
  ),
  component: BlogDetail,
});

function BlogDetail() {
  const item = Route.useLoaderData();
  return (
    <PublicLayout current="blogs">
      <a className="public-detail__back" href="/blogs">
        ← 部落格
      </a>
      <article className="public-detail">
        <div className="inner-meta">BLOG / HSULAB</div>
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
