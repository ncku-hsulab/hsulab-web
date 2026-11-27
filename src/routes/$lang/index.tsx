import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/features/home/pages/home-page";
import { getNews } from "@/features/content/server/public-posts.functions";
import { getPublications } from "@/features/publications/server/public-publications.functions";
import { isLocale } from "@/lib/i18n/locales";
import { messages } from "@/lib/i18n/messages";
import { shareMeta } from "@/features/site/lib/share-meta";
import { homeKeywords } from "@/features/site/lib/lab-identity";

export const Route = createFileRoute("/$lang/")({
  loader: async ({ params }) => {
    const locale = isLocale(params.lang) ? params.lang : "zh";
    const [news, publications] = await Promise.all([
      getNews({ data: { locale } }),
      getPublications({ data: { locale } }),
    ]);
    return { news, publications };
  },
  head: ({ params }) => {
    const locale = isLocale(params.lang) ? params.lang : "zh";
    const t = messages[locale].meta;
    return {
      meta: [
        { title: t.homeTitle },
        { name: "description", content: t.homeDescription },
        { name: "keywords", content: homeKeywords(locale) },
        ...shareMeta({ title: t.homeTitle, description: t.homeDescription, type: "website" }),
      ],
    };
  },
  component: Home,
});

function Home() {
  return <HomePage data={Route.useLoaderData()} />;
}
