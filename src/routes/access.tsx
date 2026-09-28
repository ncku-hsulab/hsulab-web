import { createFileRoute } from "@tanstack/react-router";
import { AccessPage, type Reason } from "@/features/auth/pages/access-page";

export const Route = createFileRoute("/access")({
  validateSearch: (search: Record<string, unknown>): { reason: Reason } => ({
    reason:
      search.reason === "unavailable" || search.reason === "login-failed"
        ? search.reason
        : "forbidden",
  }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "存取狀態 — HsuLab" }, { name: "robots", content: "noindex" }] }),
  component: Access,
});

function Access() {
  return <AccessPage reason={Route.useSearch().reason} />;
}
