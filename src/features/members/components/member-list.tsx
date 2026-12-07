import { useNavigate } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { useEffect, useEffectEvent } from "react";
import { AutoLoadRow } from "@ncku-hsulab/ui/auto-load-row";
import { useRowSizes } from "@ncku-hsulab/ui/hooks/use-row-sizes";
import { Footnote, ProfileRow, sectionSurface } from "@ncku-hsulab/ui/list";
import { ListToolbar } from "@ncku-hsulab/ui/list-toolbar";
import { NavAddButton } from "@ncku-hsulab/ui/nav-actions";
import { PageState, useDelayedPending, useRememberedCount } from "@ncku-hsulab/ui/loading";
import { EmptyState, Notice, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { Chip } from "@ncku-hsulab/ui/resource-list";
import { VirtualList } from "@ncku-hsulab/ui/virtual-list";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { crumbsFor } from "@/features/workspace/lib/nav";
import { type MemberAdmin } from "@/features/members/hooks/use-member-admin";
import { DirectoryBoard, type Directory } from "@/features/members/components/directory-board";

export type MemberTab = "accounts" | "public";

const tabs = [
  { value: "accounts" as const, label: "帳號管理" },
  { value: "public" as const, label: "公開頁面" },
];
/** Typing waits this long before asking the server. */
const SEARCH_DELAY = 280;

/** 成員與帳號: who has an account (帳號管理), and who appears on the public site (公開頁面). */
export function MemberList({
  admin,
  tab,
  directory,
}: {
  admin: MemberAdmin;
  tab: MemberTab;
  directory: Directory | null;
}) {
  const { filters, actions, error } = admin;
  const navigate = useNavigate();

  // Results follow the search box as the reader types.
  const typed = filters.query.trim();
  const search = useEffectEvent((query: string) => actions.loadFirst({ query, visibility: "all" }));
  useEffect(() => {
    if (tab !== "accounts" || typed === filters.applied.query) return;
    const timer = window.setTimeout(() => void search(typed), SEARCH_DELAY);
    return () => window.clearTimeout(timer);
  }, [tab, typed, filters.applied.query]);

  return (
    <>
      <PageHeader
        title="成員與帳號"
        phoneTitle="bar"
        breadcrumbs={crumbsFor("members")}
        info="管理成員的登入帳號，以及誰出現在公開網站的成員頁。"
        actions={
          <NavAddButton
            label="新增成員"
            onClick={() => void navigate({ to: "/workspace/members", search: { create: true } })}
          />
        }
      />
      <ListToolbar
        search={
          tab === "accounts"
            ? { value: filters.query, onChange: filters.setQuery, placeholder: "搜尋姓名或職稱" }
            : undefined
        }
        scopes={{
          label: "成員與帳號頁面",
          value: tab,
          options: tabs,
          onChange: (next) =>
            void navigate({
              to: "/workspace/members",
              search: next === "public" ? { tab: "public" } : {},
              replace: true,
            }),
        }}
      />
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      {tab === "public" ? (
        <DirectoryBoard
          initial={directory}
          onEdit={(id) =>
            void navigate({ to: "/workspace/members", search: { tab: "public", id } })
          }
        />
      ) : (
        <AccountList admin={admin} />
      )}
    </>
  );
}

/** Everyone, with whether they can sign in; a row opens the member. */
function AccountList({ admin }: { admin: MemberAdmin }) {
  const { listing, actions, loading, moreStatus, busy, filters } = admin;
  const items = listing.state === "ready" ? listing.items : [];
  const memory = useRowSizes(`members:${JSON.stringify(filters.applied)}`);
  const searching = Boolean(filters.applied.query);
  const hasMore = listing.state === "ready" && Boolean(listing.nextCursor);
  const skeletonRows = useRememberedCount(
    "members",
    listing.state === "ready" && !loading ? items.length : undefined,
    8,
  );
  // A refresh dims the rows in place, only once it has taken 300 ms (DESIGN.md §6.1).
  const refreshing = useDelayedPending(loading);
  const skeleton = <ListSkeleton variant="profile" rows={skeletonRows} />;
  // Every return has the same PageState at its root, so the rows fade in over a placeholder.
  if (items.length === 0 && loading) return <PageState status="loading" skeleton={skeleton} />;
  if (items.length === 0)
    return (
      <PageState status="ready" skeleton={skeleton}>
        <EmptyState
          icon={<Users />}
          title={searching ? "找不到符合的成員" : "還沒有成員"}
          info={searching ? "換個姓名或職稱試試。" : "新增成員後，可以綁定帳號與設定公開頁。"}
        />
      </PageState>
    );
  const linked = items.filter((entry) => entry.accountLinked).length;
  return (
    <PageState status="ready" skeleton={skeleton}>
      <div aria-busy={loading} className={refreshing ? "opacity-60 transition-opacity" : undefined}>
        {items.some((entry) => entry.sameName) && (
          <Notice tone="warning" className="mb-4">
            有成員同名，可能是重複的檔案。打開要保留的那份，在「帳號」搜尋對方帳號並選擇接手。
          </Notice>
        )}
        <VirtualList
          items={items}
          getKey={(entry) => entry.id}
          estimateSize={64}
          label={`成員，已載入 ${items.length} 位`}
          complete={!hasMore}
          handle={memory.handle}
          initialSizes={memory.initialSizes}
          className={sectionSurface}
          itemClassName="min-w-0"
          renderItem={(entry) => (
            <ProfileRow
              as="div"
              href={`/workspace/members?id=${entry.id}`}
              disabled={busy}
              avatar={
                <MemberAvatar
                  memberId={entry.id}
                  name={entry.displayName}
                  hasPhoto={Boolean(entry.avatarUpdatedAt)}
                  className="size-10"
                />
              }
              name={entry.displayName}
              subtitle={entry.title || "未填職稱"}
              badges={
                (!entry.accountLinked || entry.createdAtLogin || entry.sameName) && (
                  <>
                    {!entry.accountLinked && <Chip label="未綁定帳號" />}
                    {entry.createdAtLogin && <Chip label="登入時建立" />}
                    {entry.sameName && <Chip label="同名" tone="warn" />}
                  </>
                )
              }
            />
          )}
        />
        <AutoLoadRow
          className="mt-3"
          hasMore={hasMore}
          status={moreStatus}
          count={items.length}
          onLoad={() => actions.loadMore()}
          onRetry={() => actions.loadMore({ retry: true })}
          errorText="無法載入更多成員，請再試一次。"
        />
        {!hasMore && (
          <Footnote info="綁定帳號後，成員可以登入編輯自己的公開頁。" infoLabel="帳號綁定">
            {linked} 位已綁定帳號，{items.length - linked} 位尚未綁定。
          </Footnote>
        )}
        <output aria-live="polite" className="sr-only">
          {loading ? "正在更新…" : `已載入 ${items.length} 位`}
        </output>
      </div>
    </PageState>
  );
}
