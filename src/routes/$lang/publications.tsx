import { createFileRoute } from "@tanstack/react-router";
import { getPublications } from "@/features/publications/server/public-publications.functions";
import { messages } from "@/lib/i18n/messages";
import { OutputsPage } from "@/features/publications/pages/outputs-page";
import { langOf } from "@/features/content/lib/post-route";
import { scholarlyArticles } from "@/features/publications/lib/structured-data";
import { jsonLd } from "@/features/site/lib/structured-data";
import { getPublicOrigin } from "@/features/site/server/public-origin.functions";

export const Route = createFileRoute("/$lang/publications")({
  loader: async ({ params }) => {
    const [result, origin] = await Promise.all([
      getPublications({ data: { locale: langOf(params.lang) } }),
      getPublicOrigin(),
    ]);
    return { result, origin };
  },
  head: ({ params, loaderData }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.nav.publications} — HsuLab`;
    const origin = loaderData?.origin;
    const articles =
      loaderData?.result.state === "ready" && origin
        ? scholarlyArticles(loaderData.result.items, origin, langOf(params.lang))
        : null;
    return {
      meta: [
        { title },
        { name: "description", content: t.meta.publicationsDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: t.meta.publicationsDescription },
        { property: "og:type", content: "website" },
      ],
      scripts: articles ? [{ type: "application/ld+json", children: jsonLd(articles) }] : [],
    };
  },
  component: () => <OutputsPage result={Route.useLoaderData().result} />,
});
