import { createFileRoute, redirect } from "@tanstack/react-router";
import { getAdminContent } from "@/features/content/server/content-admin.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { defaultMine, type ContentKind } from "@/features/content/hooks/use-content-studio";
import { ContentStudioPage } from "@/features/content/pages/content-studio-page";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";
import { contentPending } from "@/features/workspace/components/route-pending";

export const Route = createFileRoute("/workspace/content")({
  // Members write blog posts; news and custom pages belong to editors.
  beforeLoad: ({ location, search }) =>
    requireWorkspaceAccess(
      location.href,
      search.kind === "news" || search.kind === "page" ? "editor" : "member",
    ),
  // Blog is the default; leaving it out of the URL avoids a normalising redirect.
  // `id` is the item open in the editor (edit shortcuts on public pages link here too).
  // `create` is a new draft in the editor (the 新增 links on 我的公開頁 too).
  validateSearch: (
    search: Record<string, unknown>,
  ): { kind?: ContentKind; id?: string; create?: true } => ({
    ...(search.kind === "news" || search.kind === "page" || search.kind === "blog"
      ? { kind: search.kind }
      : {}),
    ...(typeof search.id === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(search.id)
      ? { id: search.id }
      : {}),
    ...(search.create === true || search.create === "true" ? { create: true as const } : {}),
  }),
  loaderDeps: ({ search }) => ({ kind: search.kind ?? "blog" }),
  // Opening and closing the editor (?id=, ?create=) stays on this kind's list: the studio
  // keeps and refreshes its own list, so the listing is not read again.
  shouldReload: ({ cause }) => cause !== "stay",
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "內容出版 — HsuLab 網站管理" }] }),
  loader: async ({ deps: { kind } }) => {
    const result = await getAdminContent({
      data: { kind, status: "all", query: "", cursor: null, mine: defaultMine(kind) },
    });
    if (result.state === "SIGNED_OUT")
      throw redirect({
        href: workspaceSignInPath(`/workspace/content?kind=${kind}`),
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { result, kind };
  },
  pendingComponent: contentPending,
  component: ContentRoute,
});

function ContentRoute() {
  const search = Route.useSearch();
  // Search updates optimistically; pair the editor with the committed loader's kind and data.
  const { kind, result } = Route.useLoaderData();
  return (
    <ContentStudioPage
      key={kind}
      kind={kind}
      openId={search.id}
      create={search.create === true && !search.id}
      result={result}
    />
  );
}
