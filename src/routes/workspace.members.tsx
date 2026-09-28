import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";
import { getAdminMembers } from "@/features/members/server/member-admin.functions";
import { getPublicAuthStatus } from "@/features/auth/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { ErrorState, Page } from "@/features/workspace/shell/page";
import { useMemberAdmin } from "@/features/members/admin/use-member-admin";
import { Button } from "@/shared/ui/button";
import { MemberEditor } from "@/features/members/admin/member-editor";
import { MemberList } from "@/features/members/admin/member-list";

export const Route = createFileRoute("/workspace/members")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/members", "admin"),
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
  component: MembersPage,
});

const layout = getRouteApi("/workspace");

function MembersPage() {
  const { listing } = Route.useLoaderData();
  const { identity } = layout.useLoaderData();
  const selfId = identity?.state === "authenticated" ? (identity.member?.id ?? null) : null;
  const admin = useMemberAdmin(listing, selfId);
  if (admin.listing.state === "FORBIDDEN")
    return (
      <Page width="narrow">
        <ErrorState
          title="需要網站管理權限"
          description="請先以已授權的網站管理員帳號登入。"
          action={
            <Button asChild>
              <a href="/auth/login?returnTo=%2Fworkspace%2Fmembers">前往登入</a>
            </Button>
          }
        />
      </Page>
    );
  if (admin.listing.state !== "ready")
    return (
      <Page width="narrow">
        <ErrorState
          title="成員資料暫時無法讀取"
          onRetry={() => void admin.actions.loadFirst(admin.filters.applied)}
          retrying={admin.loading}
        />
      </Page>
    );
  return admin.mode === "list" ? <MemberList admin={admin} /> : <MemberEditor admin={admin} />;
}
