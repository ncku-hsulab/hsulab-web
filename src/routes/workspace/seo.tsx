import { createFileRoute } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { getSiteSeoSettingsFn } from "@/features/site/server/site-seo.functions";
import { SeoSettingsPage } from "@/features/site/pages/seo-settings-page";
import { seoPending } from "@/features/workspace/components/route-pending";

export const Route = createFileRoute("/workspace/seo")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/seo", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  staticData: { pageWidth: "narrow" },
  head: () => ({ meta: [{ title: "搜尋與分享 — HsuLab 網站管理" }] }),
  loader: () => getSiteSeoSettingsFn(),
  pendingComponent: seoPending,
  component: Seo,
});

function Seo() {
  return <SeoSettingsPage initial={Route.useLoaderData()} />;
}
