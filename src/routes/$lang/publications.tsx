import { createFileRoute } from "@tanstack/react-router";
import { getPublications } from "@/features/publications/server/public-publications.functions";
import { messages } from "@/shared/i18n/messages";
import { OutputsPage } from "@/features/publications/public/outputs-page";
import { langOf } from "@/features/content/public/post-route";

export const Route = createFileRoute("/$lang/publications")({
  loader: ({ params }) => getPublications({ data: { locale: langOf(params.lang) } }),
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.nav.publications} — HsuLab`;
    return {
      meta: [
        { title },
        { name: "description", content: t.meta.publicationsDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: t.meta.publicationsDescription },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: () => <OutputsPage result={Route.useLoaderData()} />,
});
