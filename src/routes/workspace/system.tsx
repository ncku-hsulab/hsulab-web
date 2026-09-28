import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { getPageViews } from "@/features/site/server/page-views.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { SystemPage } from "@/features/workspace/pages/system-page";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/system")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/system", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "系統總覽 — HsuLab 網站管理" }] }),
  loader: () => getPageViews(),
  component: System,
});

function System() {
  return <SystemPage summary={layout.useLoaderData().summary} views={Route.useLoaderData()} />;
}
