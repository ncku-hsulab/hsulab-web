import { createFileRoute } from "@tanstack/react-router";
import { getPublications } from "../../public-content.functions";
import { messages } from "../../i18n/messages";
import { OutputsPage } from "../../outputs/outputs-page";
import outputsCss from "../../outputs/outputs.css?url";
import { langOf } from "../../posts/post-route";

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
      links: [{ rel: "stylesheet", href: outputsCss }],
    };
  },
  component: () => <OutputsPage result={Route.useLoaderData()} />,
});
