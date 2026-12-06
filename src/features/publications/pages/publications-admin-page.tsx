import { Link, useNavigate } from "@tanstack/react-router";
import { FlaskConical, LogIn } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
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
import { DataState, EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";
import { crumbsFor } from "@/features/workspace/lib/nav";

/** Outputs admin: the list, or the editor for one output. */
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
  /** Opens this output's editor once (a public page's edit pencil links here). */
  openId?: string;
  openSection: "authors" | null;
  /** Open a new output at once (the 新增 links on 我的公開頁); the flag then leaves the URL. */
  create?: boolean;
}) {
  const admin = usePublicationAdmin(listing, people, filters);
  const navigate = useNavigate();
  const { applied } = admin.filters;
  const appliedKey = JSON.stringify(searchFromFilters(applied));

  // The address follows the list that is shown, so reloads, Back and shared links keep the
  // search and sort. Replacing the entry keeps typing from filling the history; the deep-link
  // keys are dropped once the editor has been asked to open.
  const opened = useRef(false);
  const [deepLinked] = useState(() => Boolean(openId) || create);
  const created = useRef(false);
  const ready = admin.listing.state === "ready";
  const startCreate = admin.actions.create;
  useEffect(() => {
    if (!create || !ready || created.current) return;
    created.current = true;
    void startCreate();
  }, [create, ready, startCreate]);
  const openLinked = useEffectEvent(() => {
    if (openId) void admin.actions.openItem(openId, openSection);
  });
  useEffect(() => {
    const first = !opened.current;
    opened.current = true;
    if (first) openLinked();
    // The first render already matches the address, unless deep-link keys need dropping.
    if (first && !deepLinked) return;
    void navigate({
      to: "/workspace/publications",
      search: JSON.parse(appliedKey) as ReturnType<typeof searchFromFilters>,
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  }, [appliedKey, navigate, deepLinked]);

  const editing = admin.mode !== "list";
  // The editor swaps in place (no history entry), so the navigation module's scroll memory does
  // not cover it: back from the editor lands where the list was.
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
  if (admin.listing.state !== "ready")
    return (
      <>
        {header}
        <DataState
          status={admin.loading ? "loading" : "error"}
          message="成果暫時無法讀取。"
          onRetry={() => void admin.actions.loadFirst(admin.filters.applied)}
        />
      </>
    );
  return (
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
