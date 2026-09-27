import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { bodyParagraphs, getPublicDetail } from "../../public-detail.functions";
import { PublicLayout } from "../../public-layout";
import { messages } from "../../i18n/messages";
import { useI18n } from "../../i18n/use-i18n";
import { langOf } from "../../posts/post-route";
import detailCss from "../../public-detail.css?url";

export const Route = createFileRoute("/$lang/pages/$slug")({
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  loader: async ({ params }) => {
    const result = await getPublicDetail({ data: { kind: "page", slug: params.slug } });
    if (result.state === "login")
      throw redirect({
        href: `/auth/login?returnTo=${encodeURIComponent(`/${params.lang}/pages/${params.slug}`)}`,
        reloadDocument: true,
      });
    if (result.state === "not-found") throw notFound();
    if (result.state === "unavailable") throw new Error("Public detail unavailable");
    return result.item;
  },
  head: ({ loaderData, params }) => {
    const t = messages[langOf(params.lang)];
    const item = loaderData;
    const title = item ? `${item.title} — HsuLab` : `${t.pages.fallbackTitle} — HsuLab`;
    const description = item?.description ?? t.pages.unavailable;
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
  errorComponent: PageError,
  component: PageDetail,
});

function PageError() {
  const { t } = useI18n();
  return (
    <PublicLayout>
      <output>{t.pages.unavailable}</output>
    </PublicLayout>
  );
}

function PageDetail() {
  const item = Route.useLoaderData();
  const { t, path } = useI18n();
  return (
    <PublicLayout>
      <a className="public-detail__back" href={path("/")}>
        {t.pages.back}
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
