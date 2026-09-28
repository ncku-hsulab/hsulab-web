import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { getAdminContent } from "@/features/content/server/content-admin.functions";
import { getPublicAuthStatus } from "@/features/auth/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { ContentEditorView } from "@/features/content/studio/content-editor-view";
import { ContentList } from "@/features/content/studio/content-list";
import { useContentStudio, type ContentKind } from "@/features/content/studio/use-content-studio";

export const Route = createFileRoute("/workspace/content")({
  beforeLoad: ({ location }) => requireWorkspaceAccess(location.href, "admin"),
  // Blog is the default; leaving it out of the URL avoids a normalising redirect.
  // `id` opens that item straight away (edit shortcuts on public pages link here).
  validateSearch: (search: Record<string, unknown>): { kind?: ContentKind; id?: string } => ({
    ...(search.kind === "news" || search.kind === "page" || search.kind === "blog"
      ? { kind: search.kind }
      : {}),
    ...(typeof search.id === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(search.id)
      ? { id: search.id }
      : {}),
  }),
  loaderDeps: ({ search }) => ({ kind: search.kind ?? "blog" }),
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
  const search = Route.useSearch();
  const kind = search.kind ?? "blog";
  return <ContentStudioPage key={kind} kind={kind} openId={search.id} />;
}

function ContentStudioPage({ kind, openId }: { kind: ContentKind; openId?: string }) {
  const { result } = Route.useLoaderData();
  const studio = useContentStudio(kind, result);
  const opened = useRef(false);
  useEffect(() => {
    if (!openId || opened.current) return;
    opened.current = true;
    void studio.actions.openItem(kind, openId);
  }, [openId, kind, studio.actions]);
  return studio.mode === "list" ? (
    <ContentList studio={studio} />
  ) : (
    <ContentEditorView studio={studio} />
  );
}
