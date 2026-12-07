import { useNavigate } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { getAdminMembers } from "@/features/members/server/member-admin.functions";
import type { getMemberDirectory } from "@/features/members/server/member-directory.functions";
import { useMemberAdmin } from "@/features/members/hooks/use-member-admin";
import { MemberEditor, type MemberSection } from "@/features/members/components/member-editor";
import { MemberList, type MemberTab } from "@/features/members/components/member-list";
import { crumbsFor } from "@/features/workspace/lib/nav";
import { Button } from "@ncku-hsulab/ui/button";
import { PageState, useRememberedCount } from "@ncku-hsulab/ui/loading";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";

export type MembersSearch = {
  tab?: "public";
  id?: string;
  section?: MemberSection;
  create?: true;
};

/** What the page shows, as one comparable key: the list, a new member or one member. */
const viewOf = (search: MembersSearch) =>
  search.id ? `edit:${search.id}` : search.create ? "create" : "list";

/**
 * 成員與帳號: the account list or the public directory, a new member, or one member's editor.
 * The address leads: a row, ＋, a sub-page and Back all change the URL, and the page follows
 * it (asking first when a draft would be lost). When the page itself moves on (a new member
 * saved, a member deleted), the address follows the page.
 */
export function MembersAdminPage({
  listing,
  directory,
  selfId,
  search,
}: {
  listing: Awaited<ReturnType<typeof getAdminMembers>>;
  directory: Awaited<ReturnType<typeof getMemberDirectory>> | null;
  selfId: string | null;
  search: MembersSearch;
}) {
  const admin = useMemberAdmin(listing, selfId);
  const skeletonRows = useRememberedCount(
    "members",
    admin.listing.state === "ready" ? admin.listing.items.length : undefined,
    8,
  );
  const navigate = useNavigate();
  const tab: MemberTab = search.tab === "public" ? "public" : "accounts";
  const wanted = viewOf(search);
  const shown = admin.mode === "edit" ? `edit:${admin.item?.id ?? ""}` : admin.mode;
  const shownRef = useRef(shown);
  useLayoutEffect(() => {
    shownRef.current = shown;
  });

  /** Puts the address back in line with what is shown (a declined or failed change). */
  const follow = useEffectEvent((view: string) => {
    if (view === viewOf(search)) return;
    const base = search.tab ? { tab: search.tab } : {};
    void navigate({
      to: "/workspace/members",
      search:
        view === "list"
          ? base
          : view === "create"
            ? { ...base, create: true as const, ...(search.section && { section: search.section }) }
            : {
                ...base,
                id: view.slice("edit:".length),
                ...(search.section && { section: search.section }),
              },
      replace: true,
      resetScroll: false,
    });
  });

  // One change at a time per address, so a repeated effect never opens the same view twice.
  const opening = useRef<string | null>(null);
  const open = useEffectEvent(async (view: string) => {
    opening.current = view;
    try {
      const done = search.id
        ? await admin.actions.openMember(search.id)
        : search.create
          ? await admin.actions.create()
          : await admin.actions.backToList();
      if (!done) follow(shownRef.current);
    } finally {
      if (opening.current === view) opening.current = null;
    }
  });
  useEffect(() => {
    if (wanted !== shownRef.current && wanted !== opening.current) void open(wanted);
  }, [wanted]);

  // The page moved on by itself (a new member saved, a member deleted): the address follows.
  const previous = useRef(shown);
  useEffect(() => {
    if (previous.current === shown) return;
    previous.current = shown;
    follow(shown);
  }, [shown]);

  const listHref = tab === "public" ? "/workspace/members?tab=public" : "/workspace/members";
  if (admin.listing.state === "FORBIDDEN")
    return (
      <>
        <PageHeader title="成員與帳號" breadcrumbs={crumbsFor("members")} />
        <EmptyState
          title="需要網站管理權限"
          info="請以已授權的網站管理員帳號登入。"
          action={
            <Button asChild className="rounded-full">
              <a href="/auth/login?returnTo=%2Fworkspace%2Fmembers">
                <LogIn aria-hidden />
                登入
              </a>
            </Button>
          }
        />
      </>
    );
  const ready = admin.listing.state === "ready";
  const editing = admin.mode !== "list";
  // One PageState in the same place whether or not the list is there, so a retried list fades
  // in over the placeholder. The list draws its own header.
  return (
    <>
      {!ready && <PageHeader title="成員與帳號" breadcrumbs={crumbsFor("members")} />}
      <PageState
        status={ready ? "ready" : admin.loading ? "loading" : "error"}
        skeleton={<ListSkeleton variant="profile" rows={skeletonRows} />}
        message="成員資料暫時無法讀取。"
        onRetry={() => void admin.actions.loadFirst(admin.filters.applied)}
      >
        {ready && (
          <ViewTransition viewKey={editing ? "editor" : "list"} depth={editing ? 1 : 0}>
            {editing ? (
              <MemberEditor admin={admin} section={search.section} listHref={listHref} />
            ) : (
              <MemberList admin={admin} tab={tab} directory={directory} />
            )}
          </ViewTransition>
        )}
      </PageState>
    </>
  );
}
