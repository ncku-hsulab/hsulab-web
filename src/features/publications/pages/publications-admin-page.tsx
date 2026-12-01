import { Link, useNavigate } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  getAdminPublications,
  getPublicationMembers,
} from "@/features/publications/server/publication-admin.functions";
import { ErrorState, Page } from "@/features/workspace/components/page-layout";
import { PublicationEditor } from "@/features/publications/components/publication-editor";
import { PublicationList } from "@/features/publications/components/publication-list";
import { usePublicationAdmin } from "@/features/publications/hooks/use-publication-admin";
import {
  searchFromFilters,
  type PublicationFilters,
} from "@/features/publications/lib/publication-list-params";
import { Button } from "@/components/ui/button";
import { ViewTransition } from "@/features/workspace/components/view-transition";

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

  if (admin.listing.state === "SIGNED_OUT")
    return (
      <Page width="narrow">
        <ErrorState
          title="登入已逾時"
          description="重新登入後會回到這份清單。"
          action={
            <Button
              onClick={() => {
                admin.signIn.require(() => void admin.actions.loadFirst(admin.filters.applied));
                admin.signIn.signIn();
              }}
            >
              <LogIn />
              重新登入
            </Button>
          }
        />
      </Page>
    );
  if (admin.listing.state === "FORBIDDEN")
    return (
      <Page width="narrow">
        <ErrorState
          title="沒有研究與成果的管理權限"
          description="你的帳號目前不能管理研究與成果。如果剛調整過角色，請聯絡網站管理員。"
          action={
            <Button asChild variant="outline">
              <Link to="/workspace">回到總覽</Link>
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
