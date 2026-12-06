import { createFileRoute, notFound, useLocation } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { docs } from "@/features/docs/docs";
import { DocsPage } from "@/features/docs/docs-page";

export const Route = createFileRoute("/workspace/docs/$topic")({
  beforeLoad: ({ params }) => requireWorkspaceAccess(`/workspace/docs/${params.topic}`, "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  loader: ({ params }) => {
    const topic = docs.topic(params.topic);
    if (!topic) throw notFound();
    return { title: topic.title };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.title ?? "說明"} — HsuLab 網站管理` }],
  }),
  // Going from one topic to another keeps the side list in place.
  staticData: { stableView: true, pageWidth: "wide" },
  component: Topic,
});

function Topic() {
  const { topic } = Route.useParams();
  const { hash } = useLocation();
  return <DocsPage topicId={topic} section={hash || undefined} />;
}
