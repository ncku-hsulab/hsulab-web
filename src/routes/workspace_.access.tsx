import { createFileRoute } from "@tanstack/react-router";
import { AccessPage, type Reason } from "@/features/auth/pages/access-page";
import { workspaceAppHead } from "@/features/workspace/lib/app-head";

export const Route = createFileRoute("/workspace_/access")({
  validateSearch: (search: Record<string, unknown>): { reason: Reason } => ({
    reason:
      search.reason === "unavailable" || search.reason === "login-failed"
        ? search.reason
        : "forbidden",
  }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => {
    const app = workspaceAppHead();
    return {
      meta: [{ title: "存取狀態 — HsuLab" }, { name: "robots", content: "noindex" }, ...app.meta],
      links: app.links,
    };
  },
  component: Access,
});

function Access() {
  return <AccessPage reason={Route.useSearch().reason} />;
}
