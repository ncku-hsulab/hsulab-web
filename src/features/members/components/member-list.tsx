import { ChevronRight, Link2, Link2Off, Loader2, Plus, Search, Users } from "lucide-react";
import { useState } from "react";
import { EmptyState, Notice, Page, PageHeader } from "@/features/workspace/components/page-layout";
import {
  CardItem,
  cardClass,
  FilterDock,
  FilterTabs,
} from "@/features/workspace/components/list-toolbar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { type MemberAdmin, type Visibility } from "@/features/members/hooks/use-member-admin";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

export const visibilityOptions: { value: Visibility; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "listed", label: "公開名錄" },
  { value: "hidden", label: "不顯示" },
];

export function MemberList({ admin }: { admin: MemberAdmin }) {
  const { listing, filters, actions, loading, busy, error } = admin;
  const [searchOpen, setSearchOpen] = useState(false);
  const items = listing.state === "ready" ? listing.items : [];
  const filtered = Boolean(filters.applied.query) || filters.applied.visibility !== "all";
  const load = (next: Partial<{ query: string; visibility: Visibility }>) =>
    void actions.loadFirst({ query: filters.query, visibility: filters.visibility, ...next });
  return (
    <Page className="max-lg:pt-0 max-lg:pb-40">
      <PageHeader
        eyebrow="系統"
        title="成員與帳號"
        description="成員檔案可以先建立，之後再綁定單一入口帳號。隱藏名錄不會刪除既有論文的作者署名。"
        className="max-lg:mb-0"
        actions={
          <Button
            className="rounded-full max-lg:hidden"
            onClick={() => void actions.create()}
            disabled={busy}
          >
            <Plus />
            新增成員
          </Button>
        }
      />
      <div className="sticky top-14 z-20 -mx-4 mb-4 flex items-center gap-3 bg-background/90 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:border-b lg:border-border/60 lg:px-10">
        <FilterTabs
          label="公開狀態"
          className="min-w-0 flex-1"
          value={filters.visibility}
          options={visibilityOptions}
          onChange={(next) => {
            filters.setVisibility(next);
            load({ visibility: next });
          }}
          onSearch={() => setSearchOpen(true)}
          filtered={Boolean(filters.applied.query)}
        />
        <form
          className="relative w-64 min-w-0 max-lg:hidden"
          onSubmit={(event) => {
            event.preventDefault();
            load({});
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="搜尋姓名或職稱"
            aria-label="搜尋姓名或職稱"
            value={filters.query}
            maxLength={100}
            onChange={(event) => filters.setQuery(event.target.value)}
            className="h-10 rounded-full bg-card pl-9"
          />
        </form>
      </div>
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      <output aria-live="polite" className="sr-only">
        {loading ? "正在更新…" : `已載入 ${items.length} 位`}
      </output>
      {items.length === 0 && loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={filtered ? "沒有符合條件的成員" : "尚無成員資料"}
          description={filtered ? "試試其他關鍵字或切換狀態。" : "新增第一位成員，之後可綁定帳號。"}
        />
      ) : (
        <ul
          aria-busy={loading}
          className={cn(
            "grid gap-3 transition-opacity sm:grid-cols-2 xl:grid-cols-3",
            loading && "opacity-60",
          )}
        >
          {items.map((entry, index) => (
            <CardItem key={entry.id} index={index}>
              <button
                type="button"
                disabled={busy || loading}
                onClick={() => void actions.openMember(entry.id)}
                className={cn(cardClass, "flex-row items-center gap-3.5")}
              >
                <MemberAvatar
                  memberId={entry.id}
                  name={entry.displayName}
                  hasPhoto={Boolean(entry.avatarUpdatedAt)}
                  className="size-12 text-base ring-2 ring-card transition-transform duration-300 group-hover:scale-105"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold group-hover:text-primary">
                    {entry.displayName}
                  </span>
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {entry.title || "未填職稱"}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        entry.isListed
                          ? "bg-success-soft text-success"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {entry.isListed ? "公開名錄" : "不顯示"}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                      {entry.accountLinked ? (
                        <Link2 className="size-3" aria-hidden />
                      ) : (
                        <Link2Off className="size-3" aria-hidden />
                      )}
                      {entry.accountLinked ? "已綁定帳號" : "未綁定"}
                    </span>
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </button>
            </CardItem>
          ))}
        </ul>
      )}
      {listing.state === "ready" && listing.nextCursor && (
        <div className="mt-5 flex justify-center">
          <Button
            variant="outline"
            className="rounded-full"
            disabled={loading}
            onClick={() => void actions.loadMore()}
          >
            {loading && <Loader2 className="animate-spin" />}
            載入更多
          </Button>
        </div>
      )}
      <FilterDock
        open={searchOpen}
        onOpenChange={setSearchOpen}
        title="搜尋成員"
        summary={loading ? "更新中…" : `${items.length} 位`}
        query={filters.query}
        onQueryChange={filters.setQuery}
        onSubmit={() => load({})}
        placeholder="姓名或職稱"
        searchLabel="搜尋姓名或職稱"
        filtered={Boolean(filters.applied.query)}
        onClear={() => {
          filters.setQuery("");
          load({ query: "" });
        }}
        create={{ label: "新增成員", onClick: () => void actions.create(), disabled: busy }}
      />
    </Page>
  );
}
