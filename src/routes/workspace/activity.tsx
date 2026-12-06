import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { ActivityPage } from "@/features/workspace/pages/activity-page";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/activity")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/activity", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  staticData: { pageWidth: "narrow" },
  head: () => ({ meta: [{ title: "操作紀錄 — HsuLab 網站管理" }] }),
  component: Activity,
});

function Activity() {
  return <ActivityPage summary={layout.useLoaderData().summary} />;
}
