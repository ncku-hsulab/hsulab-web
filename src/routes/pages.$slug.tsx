import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { bodyParagraphs, getPublicDetail } from "../public-detail.functions";
import { PublicLayout } from "../public-layout";
import detailCss from "../public-detail.css?url";

export const Route = createFileRoute("/pages/$slug")({
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  loader: async ({ params }) => {
    const result = await getPublicDetail({ data: { kind: "page", slug: params.slug } });
    if (result.state === "login")
      throw redirect({
        href: `/auth/login?returnTo=${encodeURIComponent(`/pages/${params.slug}`)}`,
        reloadDocument: true,
      });
    if (result.state === "not-found") throw notFound();
    if (result.state === "unavailable") throw new Error("Public detail unavailable");
    return result.item;
  },
  head: ({ loaderData }) => {
    const item = loaderData;
    const title = item ? `${item.title} — HsuLab` : "公開頁面 — HsuLab";
    const description = item?.description ?? "頁面資料暫時無法讀取。";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        ...(item?.canonicalUrl ? [{ property: "og:url", content: item.canonicalUrl }] : []),
        ...(item?.visibility === "PUBLIC"
          ? []
          : [{ name: "robots", content: "noindex, nofollow" }]),
      ],
      links: [
        { rel: "stylesheet", href: detailCss },
        ...(item?.canonicalUrl ? [{ rel: "canonical", href: item.canonicalUrl }] : []),
      ],
    };
  },
  errorComponent: () => (
    <PublicLayout>
      <output>頁面資料暫時無法讀取，請稍後再試。</output>
    </PublicLayout>
  ),
  component: PageDetail,
});

function PageDetail() {
  const item = Route.useLoaderData();
  return (
    <PublicLayout>
      <a className="public-detail__back" href="/">
        ← 首頁
      </a>
      <article className="public-detail">
        <div className="inner-meta">HSULAB / PAGE</div>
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
