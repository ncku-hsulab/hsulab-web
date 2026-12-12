import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/features/home/pages/home-page";
import { getNews } from "@/features/content/server/public-posts.functions";
import { getHomePublications } from "@/features/publications/server/public-publications.functions";
import { isLocale } from "@/lib/i18n/locales";
import { shareMeta } from "@/features/site/lib/share-meta";
import { keywordSeparator, resolveSiteSeo } from "@/features/site/lib/site-seo";
import type { getRootConfig } from "@/features/site/server/public-origin.functions";

export const Route = createFileRoute("/$lang/")({
  loader: async ({ params }) => {
    const locale = isLocale(params.lang) ? params.lang : "zh";
    const [news, publications] = await Promise.all([
      getNews({ data: { locale } }),
      getHomePublications({ data: { locale } }),
    ]);
    return { news, publications };
  },
  head: ({ params, matches }) => {
    const locale = isLocale(params.lang) ? params.lang : "zh";
    // The root loader carries the site settings; the built-in text if it is not there.
    const root = matches[0]?.loaderData as Awaited<ReturnType<typeof getRootConfig>> | undefined;
    const home = (root?.seo ?? resolveSiteSeo(null)).home[locale];
    return {
      meta: [
        { title: home.title },
        { name: "description", content: home.description },
        { name: "keywords", content: home.keywords.join(keywordSeparator(locale)) },
        ...shareMeta({ title: home.title, description: home.description, type: "website" }),
      ],
    };
  },
  component: Home,
});

function Home() {
  return <HomePage data={Route.useLoaderData()} />;
}
