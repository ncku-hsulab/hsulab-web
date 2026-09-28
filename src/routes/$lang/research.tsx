import { createFileRoute } from "@tanstack/react-router";
import { langOf } from "@/features/content/lib/post-route";
import { messages } from "@/lib/i18n/messages";
import { ResearchPage } from "@/features/research/pages/research-page";

export const Route = createFileRoute("/$lang/research")({
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.nav.research} — HsuLab`;
    return {
      meta: [
        { title },
        { name: "description", content: t.meta.researchDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: t.meta.researchDescription },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: ResearchPage,
});
