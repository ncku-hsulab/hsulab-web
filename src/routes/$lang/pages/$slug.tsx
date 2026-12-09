import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { getPublicDetail } from "@/features/content/server/public-detail.functions";
import { PublicContentError } from "@/features/content/components/public-content-error";
import { messages } from "@/lib/i18n/messages";
import { langOf } from "@/features/content/lib/post-route";
import { CustomPage } from "@/features/content/pages/custom-page";
import { PublicPageNotFound } from "@/features/content/components/public-page-not-found";
import { shareMeta } from "@/features/site/lib/share-meta";
import { cacheControl } from "@/lib/cache-control";

/** A published page, or the redirect to sign in (members-only) or to its current slug. */
async function loadPage(params: { lang: string; slug: string }) {
  const result = await getPublicDetail({ data: { kind: "page", slug: params.slug } });
  // An anonymous visitor gets the same 404 whether the page is missing or internal.
  if (result.state === "login")
    throw notFound({
      data: {
        signInHref: `/auth/login?returnTo=${encodeURIComponent(`/${params.lang}/pages/${params.slug}`)}`,
      },
    });
  if (result.state === "not-found") throw notFound();
  if (result.state === "unavailable") throw new Error("Public detail unavailable");
  if (result.item.slug !== params.slug)
    throw redirect({
      to: "/$lang/pages/$slug",
      params: { lang: langOf(params.lang), slug: result.item.slug },
      statusCode: 301,
      headers: { "Cache-Control": cacheControl.privatePage },
    });
  return result.item;
}

export const Route = createFileRoute("/$lang/pages/$slug")({
  staleTime: 0,
  gcTime: 0,
  // Members-only pages stay private; public ones are the same for everyone.
  headers: ({ loaderData }: { loaderData?: Awaited<ReturnType<typeof loadPage>> }) => ({
    "Cache-Control":
      loaderData?.visibility === "PUBLIC" ? cacheControl.publicPage : cacheControl.privatePage,
  }),
  loader: ({ params }) => loadPage(params),
  head: ({ loaderData, params }) => {
    const t = messages[langOf(params.lang)];
    const item = loaderData;
    const title = item ? `${item.title} — HsuLab` : `${t.pages.fallbackTitle} — HsuLab`;
    const description = item?.description ?? t.pages.unavailable;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        ...shareMeta({ title, description, type: "website" }),
        ...(item?.canonicalUrl ? [{ property: "og:url", content: item.canonicalUrl }] : []),
        ...(item?.visibility === "PUBLIC"
          ? []
          : [{ name: "robots", content: "noindex, nofollow" }]),
      ],
      links: item?.canonicalUrl ? [{ rel: "canonical", href: item.canonicalUrl }] : [],
    };
  },
  notFoundComponent: ({ data }) => (
    <PublicPageNotFound signInHref={(data as { signInHref?: string } | undefined)?.signInHref} />
  ),
  errorComponent: ({ reset }) => <PublicContentError reset={reset} kind="page" />,
  component: PageDetail,
});

function PageDetail() {
  return <CustomPage item={Route.useLoaderData()} />;
}
