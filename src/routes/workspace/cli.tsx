import { createFileRoute } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { CliPage } from "@/features/cli/pages/cli-page";

export const Route = createFileRoute("/workspace/cli")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/cli", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "命令列工具 — HsuLab 網站管理" }] }),
  component: CliPage,
});
