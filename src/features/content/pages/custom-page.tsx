import { bodyParagraphs, getPublicDetail } from "@/features/content/server/public-detail.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { useI18n } from "@/lib/i18n/use-i18n";

export type CustomPageItem = Extract<
  Awaited<ReturnType<typeof getPublicDetail>>,
  { state: "ready" }
>["item"];

/** A published custom page. */
export function CustomPage({ item }: { item: CustomPageItem }) {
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
