import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  getAdminPublications,
  getPublicationMembers,
} from "@/features/publications/server/publication-admin.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { PublicationsAdminPage } from "@/features/publications/pages/publications-admin-page";
import {
  filtersFromSearch,
  parsePublicationSearch,
} from "@/features/publications/lib/publication-list-params";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";
import { publicationsPending } from "@/features/workspace/components/route-pending";

export const Route = createFileRoute("/workspace/publications")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/publications", "member"),
  // Search, filters and sort live in the URL (defaults left out); `edit` opens one output,
  // e.g. from the pencil on a public output page.
  // `create` opens a new output straight away (the 新增 links on 我的公開頁).
  validateSearch: (search: Record<string, unknown>) => ({
    ...parsePublicationSearch(search),
    ...(search.create === true || search.create === "true" ? { create: true as const } : {}),
  }),
  // The page loads further lists itself and only mirrors them into the URL, so changing a
  // filter does not run this loader again; entering the page (a revisit shows the cached list
  // and reloads it in the background) or a write's refresh does.
  shouldReload: ({ cause }) => cause !== "stay",
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "研究與成果 — HsuLab 網站管理" }] }),
  loader: async ({ location }) => {
    const filters = filtersFromSearch(parsePublicationSearch(location.search));
    const [listing, people] = await Promise.all([
      getAdminPublications({ data: { ...filters, cursor: null } }),
      getPublicationMembers(),
    ]);
    if (listing.state === "SIGNED_OUT")
      throw redirect({
        href: workspaceSignInPath(location.href),
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { listing, people, filters };
  },
  pendingComponent: publicationsPending,
  component: PublicationsRoute,
});

function PublicationsRoute() {
  const { listing, people, filters } = Route.useLoaderData();
  const { edit, section, create } = Route.useSearch();
  return (
    <PublicationsAdminPage
      listing={listing}
      people={people}
      filters={filters}
      openId={edit}
      openSection={section ?? null}
      create={create === true}
    />
  );
}
