import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { getPublicDetail } from "@/features/content/server/public-detail.functions";
import { PublicLayout } from "@/features/site/components/public-layout";
import { messages } from "@/lib/i18n/messages";
import { useI18n } from "@/lib/i18n/use-i18n";
import { langOf } from "@/features/content/lib/post-route";
import { CustomPage } from "@/features/content/pages/custom-page";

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
    if (result.item.slug !== params.slug)
      throw redirect({
        to: "/$lang/pages/$slug",
        params: { lang: langOf(params.lang), slug: result.item.slug },
        statusCode: 301,
        headers: { "Cache-Control": "private, no-store" },
      });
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
      links: item?.canonicalUrl ? [{ rel: "canonical", href: item.canonicalUrl }] : [],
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
  return <CustomPage item={Route.useLoaderData()} />;
}
