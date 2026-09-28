import { createFileRoute } from "@tanstack/react-router";
import { messages } from "@/shared/i18n/messages";
import { langOf } from "@/features/content/public/post-route";
import { SeriesIndexPage } from "@/features/content/public/series-pages";
import { getPublicSeriesList } from "@/features/content/server/public-posts.functions";

export const Route = createFileRoute("/$lang/blogs/series/")({
  loader: ({ params }) => getPublicSeriesList({ data: { locale: langOf(params.lang) } }),
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.posts.seriesIndex} — HsuLab`;
    return {
      meta: [
        { title },
        { name: "description", content: t.posts.seriesDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: t.posts.seriesDescription },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: () => <SeriesIndexPage result={Route.useLoaderData()} />,
});
