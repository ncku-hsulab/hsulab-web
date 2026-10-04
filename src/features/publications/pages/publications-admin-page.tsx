import {
  getAdminPublications,
  getPublicationMembers,
} from "@/features/publications/server/publication-admin.functions";
import { ErrorState, Page } from "@/features/workspace/components/page-layout";
import { PublicationEditor } from "@/features/publications/components/publication-editor";
import { PublicationList } from "@/features/publications/components/publication-list";
import { usePublicationAdmin } from "@/features/publications/hooks/use-publication-admin";
import { Button } from "@/components/ui/button";
import { ViewTransition } from "@/features/workspace/components/view-transition";

/** Outputs admin: the list, or the editor for one output. */
export function PublicationsAdminPage({
  listing,
  people,
}: {
  listing: Awaited<ReturnType<typeof getAdminPublications>>;
  people: Awaited<ReturnType<typeof getPublicationMembers>>;
}) {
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
  const editing = admin.mode !== "list";
  return (
    <ViewTransition viewKey={editing ? "editor" : "list"} depth={editing ? 1 : 0}>
      {editing ? <PublicationEditor admin={admin} /> : <PublicationList admin={admin} />}
    </ViewTransition>
  );
}
