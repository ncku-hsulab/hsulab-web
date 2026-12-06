import { createFileRoute } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { DocsPage } from "@/features/docs/docs-page";

export const Route = createFileRoute("/workspace/docs/")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/docs", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  staticData: { pageWidth: "wide" },
  head: () => ({ meta: [{ title: "說明 — HsuLab 網站管理" }] }),
  component: () => <DocsPage />,
});
