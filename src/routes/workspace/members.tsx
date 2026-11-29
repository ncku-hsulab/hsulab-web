import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";
import { getAdminMembers } from "@/features/members/server/member-admin.functions";
import { getMemberDirectory } from "@/features/members/server/member-directory.functions";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { MembersAdminPage } from "@/features/members/pages/members-admin-page";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";

export const Route = createFileRoute("/workspace/members")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/members", "admin"),
  // Two pages: account management (default) and the public directory. `id` opens that
  // member's editor straight away (the pencil on a public member page links here).
  validateSearch: (search: Record<string, unknown>): { tab?: "public"; id?: string } => ({
    ...(search.tab === "public" ? { tab: "public" as const } : {}),
    ...(typeof search.id === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(search.id)
      ? { id: search.id }
      : {}),
  }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "成員與帳號 — HsuLab 網站管理" }] }),
  loaderDeps: ({ search }) => ({ tab: search.tab }),
  loader: async ({ deps }) => {
    const [listing, directory] = await Promise.all([
      getAdminMembers({ data: { query: "", visibility: "all", cursor: null } }),
      deps.tab === "public" ? getMemberDirectory() : null,
    ]);
    const signedIn = listing.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (listing.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: workspaceSignInPath("/workspace/members"),
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { listing, directory, signedIn };
  },
  component: MembersRoute,
});

const layout = getRouteApi("/workspace");

function MembersRoute() {
  const { identity } = layout.useLoaderData();
  const selfId = identity?.state === "authenticated" ? (identity.member?.id ?? null) : null;
  const { tab, id } = Route.useSearch();
  const data = Route.useLoaderData();
  return (
    <MembersAdminPage
      listing={data.listing}
      directory={data.directory}
      selfId={selfId}
      tab={tab === "public" ? "public" : "accounts"}
      openId={id}
    />
  );
}
