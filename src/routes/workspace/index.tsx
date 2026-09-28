import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { DashboardPage } from "@/features/workspace/pages/dashboard-page";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/")({
  head: () => ({ meta: [{ title: "總覽 — HsuLab 網站管理" }] }),
  component: WorkspaceHome,
});

function WorkspaceHome() {
  return <DashboardPage {...layout.useLoaderData()} />;
}
