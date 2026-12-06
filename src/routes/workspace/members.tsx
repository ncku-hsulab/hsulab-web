import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";
import { getAdminMembers } from "@/features/members/server/member-admin.functions";
import { getMemberDirectory } from "@/features/members/server/member-directory.functions";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { MembersAdminPage, type MembersSearch } from "@/features/members/pages/members-admin-page";
import { parseMemberSection } from "@/features/members/components/member-editor";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";
import { membersPending } from "@/features/workspace/components/route-pending";

export const Route = createFileRoute("/workspace/members")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/members", "admin"),
  staticData: { pageWidth: "narrow" },
  // Two lists: account management (default) and the public directory. `id` opens that
  // member's editor (the pencil on a public member page links here), `section` one of its
  // sub-pages, `create` a new member's form. The page follows these as you move around.
  validateSearch: (search: Record<string, unknown>): MembersSearch => {
    const id =
      typeof search.id === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(search.id)
        ? search.id
        : undefined;
    const section = parseMemberSection(search.section);
    return {
      ...(search.tab === "public" ? { tab: "public" as const } : {}),
      ...(id ? { id } : {}),
      ...(section && (id || search.create) ? { section } : {}),
      ...(!id && (search.create === true || search.create === "true")
        ? { create: true as const }
        : {}),
    };
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "成員與帳號 — HsuLab 網站管理" }] }),
  loaderDeps: ({ search }) => ({ tab: search.tab }),
  // The member list loads further pages itself; moving between members and sub-pages only
  // changes the address, so the loader runs again only on entering the page (a revisit shows
  // the cached list and reloads it in the background) or when the list (tab) changes.
  shouldReload: ({ cause }) => cause !== "stay",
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
  pendingComponent: membersPending,
  component: MembersRoute,
});

const layout = getRouteApi("/workspace");

function MembersRoute() {
  const { identity } = layout.useLoaderData();
  const selfId = identity?.state === "authenticated" ? (identity.member?.id ?? null) : null;
  const search = Route.useSearch();
  const data = Route.useLoaderData();
  return (
    <MembersAdminPage
      listing={data.listing}
      directory={data.directory}
      selfId={selfId}
      search={search}
    />
  );
}
