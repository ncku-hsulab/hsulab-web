import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronRight, FileText, FolderTree, Loader2, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateFab, EmptyState, ErrorState, Notice, Page, PageHeader } from "../shell/page";
import { StatusBadge } from "../status-badge";
import { Segmented } from "../segmented";
import {
  createLabels,
  kindNames,
  kindPaths,
  type ContentKind,
  type ContentStudio,
  type StatusFilter,
} from "./use-content-studio";
import { formatTaipei } from "../format-date";
import { usePostOptions } from "./post-settings";
import { TaxonomyManager } from "./taxonomy-manager";

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "DRAFT", label: "草稿" },
  { value: "PUBLISHED", label: "已發布" },
];

const descriptions: Record<ContentKind, string> = {
  blog: "文章與研究紀錄，發布後出現在公開部落格。",
  news: "實驗室公告與近期動態，依發布時間排列。",
  page: "規則、介紹等常設內容；可設為僅成員可見。",
};

export function ContentList({ studio }: { studio: ContentStudio }) {
  const { kind, listing, items, filters, list, status, actions, notice } = studio;
  const filtered = filters.applied.status !== "all" || Boolean(filters.applied.query);
  const isPost = kind !== "page";
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  const postOptions = usePostOptions(isPost && taxonomyOpen);

  return (
    <Page className="max-lg:pb-24">
      <KindTabs kind={kind} />
      <PageHeader
        title={kindNames[kind]}
        description={descriptions[kind]}
        actions={
          listing.state === "ready" && (
            <>
              {isPost && (
                <Button variant="outline" onClick={() => setTaxonomyOpen(true)}>
                  <FolderTree />
                  <span className="max-sm:sr-only">分類與系列</span>
                </Button>
              )}
              <Button
                className="max-lg:hidden"
                onClick={() => void actions.newDraft()}
                disabled={status.busy || list.loading}
              >
                <Plus />
                {createLabels[kind]}
              </Button>
            </>
          )
        }
      />

      {listing.state === "FORBIDDEN" ? (
        <ErrorState
          title="需要網站管理權限"
          description="請先以已授權的網站管理員帳號登入。"
          action={
            <Button asChild>
              <a
                href={`/auth/login?returnTo=${encodeURIComponent(`/workspace/content?kind=${kind}`)}`}
              >
                前往登入
              </a>
            </Button>
          }
        />
      ) : listing.state !== "ready" ? (
        <ErrorState
          title="內容暫時無法讀取"
          description="可能是網路或伺服器暫時中斷。"
          onRetry={() => void list.loadFirst(filters.applied)}
          retrying={list.loading}
        />
      ) : (
        <section aria-labelledby="content-list-heading" aria-busy={list.loading}>
          <h2 id="content-list-heading" className="sr-only">
            {kindNames[kind]}清單
          </h2>
          {notice && (
            <Notice tone={notice.tone} className="mb-4">
              {notice.text}
            </Notice>
          )}
          <div className="sticky top-14 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b border-border/60 bg-background/95 px-4 py-2.5 backdrop-blur sm:gap-3 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10">
            <form
              className="relative min-w-0 flex-1 sm:max-w-sm"
              onSubmit={(event) => {
                event.preventDefault();
                void list.loadFirst({ kind, status: filters.statusFilter, query: filters.query });
              }}
            >
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={filters.query}
                onChange={(event) => filters.setQuery(event.target.value)}
                placeholder="搜尋標題或網址"
                aria-label={`搜尋${kindNames[kind]}`}
                maxLength={100}
                className="h-10 bg-card pl-9"
              />
            </form>
            <Segmented
              label="篩選發布狀態"
              value={filters.statusFilter}
              options={statusOptions}
              onChange={(next) => {
                filters.setStatusFilter(next);
                void list.loadFirst({ kind, status: next, query: filters.query });
              }}
            />
            <output
              aria-live="polite"
              className="text-[13px] text-muted-foreground max-sm:sr-only sm:ml-auto"
            >
              {list.loading ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="size-3.5 animate-spin" />
                  正在更新…
                </span>
              ) : (
                list.error || `已載入 ${items.length} 筆`
              )}
            </output>
          </div>

          {items.length === 0 && list.loading ? (
            <ListSkeleton />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<FileText />}
              title={filtered ? "沒有符合條件的內容" : `還沒有${kindNames[kind]}`}
              description={
                filtered
                  ? "試試其他關鍵字，或切換到「全部」。"
                  : "建立第一篇草稿，完成後再發布到公開網站。"
              }
              action={
                !filtered && (
                  <Button onClick={() => void actions.newDraft()}>
                    <Plus />
                    {createLabels[kind]}
                  </Button>
                )
              }
            />
          ) : (
            <div
              className={cn(
                "overflow-hidden rounded-xl border border-border bg-card shadow-soft transition-opacity",
                list.loading && "opacity-60",
              )}
            >
              <div className="hidden grid-cols-[minmax(0,1fr)_110px_120px_32px] gap-4 border-b border-border bg-muted/50 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid">
                <span>標題 / 網址</span>
                <span>狀態</span>
                <span>更新日期</span>
                <span />
              </div>
              <ul className="divide-y divide-border">
                {items.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      disabled={status.busy || list.loading}
                      onClick={() => void actions.openItem(entry.kind, entry.id)}
                      className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3.5 text-left transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 disabled:cursor-wait md:grid-cols-[minmax(0,1fr)_110px_120px_32px] md:px-5"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium group-hover:text-primary">
                          {entry.title}
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 truncate font-mono text-xs text-muted-foreground">
                          {entry.locale && (
                            <span className="rounded border border-border px-1.5 py-px font-sans text-[11px] text-foreground/70">
                              {entry.locale === "en" ? "EN" : "中文"}
                            </span>
                          )}
                          <span className="truncate">
                            /{entry.locale ?? "zh"}/{kindPaths[kind]}/{entry.slug}
                          </span>
                        </span>
                      </span>
                      <span className="row-start-2 md:row-start-auto">
                        <StatusBadge status={entry.status} />
                      </span>
                      <time
                        dateTime={entry.updatedAt}
                        className="row-start-2 text-right text-[13px] text-muted-foreground tabular-nums md:row-start-auto md:text-left"
                      >
                        {formatTaipei(entry.updatedAt, "date")}
                      </time>
                      <ChevronRight className="hidden size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:block" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {listing.nextCursor && (
            <div className="mt-4 flex justify-center">
              <Button
                variant="outline"
                disabled={list.loading}
                onClick={() => void list.loadMore()}
              >
                {list.loading && <Loader2 className="animate-spin" />}
                載入更多
              </Button>
            </div>
          )}
        </section>
      )}
      {listing.state === "ready" && (
        <CreateFab
          label={createLabels[kind]}
          disabled={status.busy || list.loading}
          onClick={() => void actions.newDraft()}
        />
      )}
      {isPost && (
        <TaxonomyManager
          open={taxonomyOpen}
          onOpenChange={setTaxonomyOpen}
          options={postOptions.options}
          onChanged={postOptions.reload}
        />
      )}
    </Page>
  );
}

/** Kind switcher for small screens, where the sidebar is collapsed into the tab bar. */
function KindTabs({ kind }: { kind: ContentKind }) {
  return (
    <nav
      aria-label="內容類別"
      className="-mx-4 mb-5 flex gap-1 overflow-x-auto no-scrollbar overflow-y-hidden border-b border-border px-4 lg:hidden"
    >
      {(["blog", "news", "page"] as const).map((entry) => (
        <Link
          key={entry}
          to="/workspace/content"
          search={{ kind: entry }}
          aria-current={kind === entry ? "page" : undefined}
          className="relative -mb-px shrink-0 border-b-2 border-transparent px-3 py-2.5 text-sm text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:font-medium aria-[current=page]:text-foreground"
        >
          {kindNames[entry]}
        </Link>
      ))}
    </nav>
  );
}

function ListSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      {Array.from({ length: 4 }, (_, index) => (
        <div
          key={index}
          className="flex items-center gap-4 border-b border-border px-5 py-4 last:border-0"
        >
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-5 w-14 rounded-full" />
        </div>
      ))}
    </div>
  );
}
