import { createFileRoute } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { CliGuidePage } from "@/features/cli/pages/cli-guide-page";

// A page of its own beside /workspace/cli (hsulab-cli › 撰寫文章與頁面).
export const Route = createFileRoute("/workspace/cli_/content")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/cli/content", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  staticData: { pageWidth: "narrow" },
  head: () => ({ meta: [{ title: "撰寫文章與頁面 — hsulab-cli" }] }),
  component: () => <CliGuidePage topic="content" />,
});
