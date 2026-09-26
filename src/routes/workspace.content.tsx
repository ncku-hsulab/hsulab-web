import { createFileRoute, redirect } from "@tanstack/react-router";
import { getAdminContent } from "../content-admin.functions";
import { getPublicAuthStatus } from "../public-auth.functions";
import { requireWorkspaceAccess } from "../workspace-access";
import { ContentEditorView } from "../workspace/content/content-editor-view";
import { ContentList } from "../workspace/content/content-list";
import { useContentStudio, type ContentKind } from "../workspace/content/use-content-studio";

export const Route = createFileRoute("/workspace/content")({
  beforeLoad: ({ search }) =>
    requireWorkspaceAccess(`/workspace/content?kind=${search.kind}`, "admin"),
  validateSearch: (search: Record<string, unknown>): { kind: ContentKind } => ({
    kind: search.kind === "news" || search.kind === "page" ? search.kind : "blog",
  }),
  loaderDeps: ({ search }) => ({ kind: search.kind }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "內容出版 — HsuLab 網站管理" }] }),
  loader: async ({ deps: { kind } }) => {
    const result = await getAdminContent({
      data: { kind, status: "all", query: "", cursor: null },
    });
    const signedIn = result.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (result.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: `/auth/login?returnTo=${encodeURIComponent(`/workspace/content?kind=${kind}`)}`,
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { result, signedIn, kind };
  },
  component: ContentRoute,
});

function ContentRoute() {
  const { kind } = Route.useSearch();
  return <ContentStudioPage key={kind} kind={kind} />;
}

function ContentStudioPage({ kind }: { kind: ContentKind }) {
  const { result } = Route.useLoaderData();
  const studio = useContentStudio(kind, result);
  return studio.mode === "list" ? (
    <ContentList studio={studio} />
  ) : (
    <ContentEditorView studio={studio} />
  );
}
