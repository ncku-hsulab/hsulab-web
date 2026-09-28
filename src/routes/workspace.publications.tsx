import { createFileRoute, redirect } from "@tanstack/react-router";
import { getPublicAuthStatus } from "@/features/auth/public-auth.functions";
import {
  getAdminPublications,
  getPublicationMembers,
} from "@/features/publications/server/publication-admin.functions";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { ErrorState, Page } from "@/features/workspace/shell/page";
import { PublicationEditor } from "@/features/publications/admin/publication-editor";
import { PublicationList } from "@/features/publications/admin/publication-list";
import { usePublicationAdmin } from "@/features/publications/admin/use-publication-admin";
import { Button } from "@/shared/ui/button";

export const Route = createFileRoute("/workspace/publications")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/publications", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "研究與成果 — HsuLab 網站管理" }] }),
  loader: async () => {
    const [listing, people] = await Promise.all([
      getAdminPublications({ data: { query: "", status: "all", type: "all", cursor: null } }),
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
  component: PublicationsPage,
});

function PublicationsPage() {
  const { listing, people } = Route.useLoaderData();
  const admin = usePublicationAdmin(listing, people);
  if (admin.listing.state === "FORBIDDEN")
    return (
      <Page width="narrow">
        <ErrorState
          title="需要網站管理權限"
          description="請先以已授權的網站管理員帳號登入。"
          action={
            <Button asChild>
              <a href="/auth/login?returnTo=%2Fworkspace%2Fpublications">前往登入</a>
            </Button>
          }
        />
      </Page>
    );
  if (admin.listing.state !== "ready")
    return (
      <Page width="narrow">
        <ErrorState
          title="發表物暫時無法讀取"
          onRetry={() => void admin.actions.loadFirst(admin.filters.applied)}
          retrying={admin.loading}
        />
      </Page>
    );
  return admin.mode === "list" ? (
    <PublicationList admin={admin} />
  ) : (
    <PublicationEditor admin={admin} />
  );
}
