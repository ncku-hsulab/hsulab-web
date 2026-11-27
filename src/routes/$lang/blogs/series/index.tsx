import { createFileRoute } from "@tanstack/react-router";
import { messages } from "@/lib/i18n/messages";
import { langOf } from "@/features/content/lib/post-route";
import { SeriesIndexPage } from "@/features/content/pages/series-index-page";
import { getPublicSeriesList } from "@/features/content/server/public-posts.functions";
import { shareMeta } from "@/features/site/lib/share-meta";

export const Route = createFileRoute("/$lang/blogs/series/")({
  loader: ({ params }) => getPublicSeriesList({ data: { locale: langOf(params.lang) } }),
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.posts.seriesIndex} — HsuLab`;
    return {
      meta: [
        { title },
        { name: "description", content: t.posts.seriesDescription },
        ...shareMeta({ title, description: t.posts.seriesDescription, type: "website" }),
      ],
    };
  },
  component: () => <SeriesIndexPage result={Route.useLoaderData()} />,
});
