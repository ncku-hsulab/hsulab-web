import { createFileRoute } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { CliGuidePage } from "@/features/cli/pages/cli-guide-page";

// A page of its own beside /workspace/cli (hsulab-cli › 研究成果).
export const Route = createFileRoute("/workspace/cli_/publications")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/cli/publications", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  staticData: { pageWidth: "narrow" },
  head: () => ({ meta: [{ title: "研究成果 — hsulab-cli" }] }),
  component: () => <CliGuidePage topic="publications" />,
});
