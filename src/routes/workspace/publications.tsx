import { createFileRoute, redirect } from "@tanstack/react-router";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import {
  getAdminPublications,
  getPublicationMembers,
} from "@/features/publications/server/publication-admin.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { PublicationsAdminPage } from "@/features/publications/pages/publications-admin-page";

export const Route = createFileRoute("/workspace/publications")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/publications", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "研究與成果 — HsuLab 網站管理" }] }),
  loader: async () => {
    const [listing, people] = await Promise.all([
      getAdminPublications({
        data: { query: "", status: "all", type: "all", cursor: null, mine: true },
      }),
      getPublicationMembers(),
    ]);
    const signedIn = listing.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (listing.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fpublications",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { listing, people, signedIn };
  },
  component: PublicationsRoute,
});

function PublicationsRoute() {
  return <PublicationsAdminPage {...Route.useLoaderData()} />;
}
