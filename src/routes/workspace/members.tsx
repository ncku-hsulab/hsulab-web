import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";
import { getAdminMembers } from "@/features/members/server/member-admin.functions";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { MembersAdminPage } from "@/features/members/pages/members-admin-page";

export const Route = createFileRoute("/workspace/members")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/members", "admin"),
  // Two pages: account management (default) and the public directory.
  validateSearch: (search: Record<string, unknown>): { tab?: "public" } =>
    search.tab === "public" ? { tab: "public" } : {},
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "成員與帳號 — HsuLab 網站管理" }] }),
  loader: async () => {
    const listing = await getAdminMembers({ data: { query: "", visibility: "all", cursor: null } });
    const signedIn = listing.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (listing.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fmembers",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { listing, signedIn };
  },
  component: MembersRoute,
});

const layout = getRouteApi("/workspace");

function MembersRoute() {
  const { identity } = layout.useLoaderData();
  const selfId = identity?.state === "authenticated" ? (identity.member?.id ?? null) : null;
  const { tab } = Route.useSearch();
  return (
    <MembersAdminPage
      listing={Route.useLoaderData().listing}
      selfId={selfId}
      tab={tab === "public" ? "public" : "accounts"}
    />
  );
}
