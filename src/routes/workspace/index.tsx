import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { DashboardPage } from "@/features/workspace/pages/dashboard-page";
import { dashboardPending } from "@/features/workspace/components/route-pending";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/")({
  head: () => ({ meta: [{ title: "總覽 — HsuLab 網站管理" }] }),
  pendingComponent: dashboardPending,
  component: WorkspaceHome,
});

function WorkspaceHome() {
  return <DashboardPage {...layout.useLoaderData()} />;
}
