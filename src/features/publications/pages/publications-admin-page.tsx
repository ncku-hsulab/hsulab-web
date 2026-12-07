import { Link, useNavigate } from "@tanstack/react-router";
import { FlaskConical, LogIn } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  getAdminPublications,
  getPublicationMembers,
} from "@/features/publications/server/publication-admin.functions";
import { PublicationEditor } from "@/features/publications/components/publication-editor";
import { PublicationList } from "@/features/publications/components/publication-list";
import { usePublicationAdmin } from "@/features/publications/hooks/use-publication-admin";
import {
  searchFromFilters,
  type PublicationFilters,
} from "@/features/publications/lib/publication-list-params";
import { Button } from "@ncku-hsulab/ui/button";
import { contentScrollTop, scrollContentTo } from "@ncku-hsulab/ui/lib/scroll-root";
import { PageState, useRememberedCount } from "@ncku-hsulab/ui/loading";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";
import { crumbsFor } from "@/features/workspace/lib/nav";

/**
 * Outputs admin: the list, or the editor for one output (`?edit=`, or `?create=true` for a new
 * one). Opening the editor is a navigation a level deeper, so it slides in and the browser's
 * Back returns to the list where it was.
 */
export function PublicationsAdminPage({
  listing,
  people,
  filters,
  openId,
  openSection,
  create = false,
}: {
  listing: Awaited<ReturnType<typeof getAdminPublications>>;
  people: Awaited<ReturnType<typeof getPublicationMembers>>;
  filters: PublicationFilters;
  /** The output open in the editor (a public page's edit pencil links here too). */
  openId?: string;
  openSection: "authors" | null;
  /** A new output in the editor (the 新增 links on 我的公開頁 too). */
  create?: boolean;
}) {
  const admin = usePublicationAdmin(listing, people, filters, {
    edit: openId,
    section: openSection ?? undefined,
    create,
  });
  const skeletonRows = useRememberedCount(
    "publications",
    admin.listing.state === "ready" ? admin.listing.items.length : undefined,
    8,
  );
  const navigate = useNavigate();
  const { applied } = admin.filters;
  const appliedKey = JSON.stringify(searchFromFilters(applied));

  // The address follows the list that is shown, so reloads, Back and shared links keep the
  // search and sort. Replacing the entry keeps typing from filling the history; the open
  // output's keys stay.
  const mirrored = useRef(appliedKey);
  useEffect(() => {
    if (mirrored.current === appliedKey) return;
    mirrored.current = appliedKey;
    void navigate({
      from: "/workspace/publications",
      to: ".",
      search: ({ edit, section, create }) => ({
        ...(JSON.parse(appliedKey) as ReturnType<typeof searchFromFilters>),
        ...(edit ? { edit } : {}),
        ...(section ? { section } : {}),
        ...(create ? { create } : {}),
      }),
      replace: true,
      resetScroll: false,
    });
  }, [appliedKey, navigate]);

  const editing = admin.mode !== "list";
  // The list unmounts while the editor is open; back from the editor lands where it was.
  const listScroll = useRef<number | null>(null);

  const header = (
    <PageHeader title="研究與成果" phoneTitle="bar" breadcrumbs={crumbsFor("publications")} />
  );
  if (admin.listing.state === "SIGNED_OUT")
    return (
      <>
        {header}
        <EmptyState
          icon={<LogIn />}
          title="登入已逾時"
          info="重新登入後會回到這份清單。"
          action={
            <Button
              className="rounded-full"
              onClick={() => {
                admin.signIn.require(() => void admin.actions.loadFirst(admin.filters.applied));
                admin.signIn.signIn();
              }}
            >
              重新登入
            </Button>
          }
        />
      </>
    );
  if (admin.listing.state === "FORBIDDEN")
    return (
      <>
        {header}
        <EmptyState
          icon={<FlaskConical />}
          title="沒有研究與成果的管理權限"
          info="你的帳號目前不能管理研究與成果。如果剛調整過角色，請聯絡網站管理員。"
          action={
            <Button asChild variant="ghost" className="rounded-full">
              <Link to="/workspace">回到總覽</Link>
            </Button>
          }
        />
      </>
    );
  const ready = admin.listing.state === "ready";
  // One PageState in the same place whether or not the list is there, so a retried list fades
  // in over the placeholder instead of replacing it at once. The list draws its own header.
  return (
    <>
      {!ready && header}
      <PageState
        status={ready ? "ready" : admin.loading ? "loading" : "error"}
        skeleton={<ListSkeleton variant="two-line" rows={skeletonRows} />}
        message="成果暫時無法讀取。"
        onRetry={() => void admin.actions.loadFirst(admin.filters.applied)}
      >
        {ready && (
          <ViewTransition
            viewKey={editing ? "editor" : "list"}
            depth={editing ? 1 : 0}
            // The list reads as a column of rows; the editor keeps the room for its settings panel.
            width={editing ? undefined : "narrow"}
          >
            {editing ? (
              <PublicationEditor admin={admin} />
            ) : (
              <>
                <RememberScroll memory={listScroll} />
                <PublicationList admin={admin} />
              </>
            )}
          </ViewTransition>
        )}
      </PageState>
    </>
  );
}

/** Puts the content area back where it was when this last unmounted, and records it again. */
function RememberScroll({ memory }: { memory: { current: number | null } }) {
  useLayoutEffect(() => {
    if (memory.current !== null) scrollContentTo(memory.current);
    // Layout cleanups run before the list leaves the page, while its scroll is still there.
    return () => {
      memory.current = contentScrollTop();
    };
  }, [memory]);
  return null;
}
