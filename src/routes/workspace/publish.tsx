import { createFileRoute } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { ContentHubPage } from "@/features/content/pages/content-hub-page";
import { getContentOverview } from "@/features/content/server/content-overview.functions";
import { publishPending } from "@/features/workspace/components/route-pending";

export const Route = createFileRoute("/workspace/publish")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/publish", "member"),
  staticData: { pageWidth: "narrow" },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "內容 — HsuLab 網站管理" }] }),
  loader: () => getContentOverview(),
  pendingComponent: publishPending,
  component: Publish,
});

function Publish() {
  return <ContentHubPage overview={Route.useLoaderData()} />;
}
