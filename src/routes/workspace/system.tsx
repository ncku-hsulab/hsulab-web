import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { SystemPage } from "@/features/workspace/pages/system-page";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/system")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/system", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  staticData: { pageWidth: "narrow" },
  head: () => ({ meta: [{ title: "系統 — HsuLab 網站管理" }] }),
  component: System,
});

function System() {
  return <SystemPage summary={layout.useLoaderData().summary} />;
}
