import { Link } from "@tanstack/react-router";
import { TourLink } from "@/features/tour/components/tour-link";
import { useState } from "react";
import { ArrowUpRight, FileText, FolderTree, LogIn, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  EmptyState,
  ErrorState,
  Notice,
  Page,
  PageHeader,
} from "@/features/workspace/components/page-layout";
import { cardClass, FilterDock, FilterTabs } from "@/features/workspace/components/list-toolbar";
import { PagedCardGrid } from "@/features/workspace/components/paged-card-grid";
import { StatusBadge } from "@/features/workspace/components/status-badge";
import {
  createLabels,
  kindNames,
  kindPaths,
  type ContentKind,
  type ContentStudio,
  type StatusFilter,
} from "@/features/content/hooks/use-content-studio";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { usePostOptions } from "./post-settings";
import { TaxonomyManager } from "./taxonomy-manager";
import { Trash2 } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DeletionActions } from "@/features/workspace/components/deletion-wizard";
import { DraftDeletion } from "./draft-deletion";
import { MineToggle } from "@/features/workspace/components/mine-toggle";
import { hasLevel } from "@/features/auth/lib/website-level";
import { SignInAgainNotice } from "@/features/workspace/components/sign-in-again";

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
  const { kind, listing, items, filters, list, status, actions, notice, viewer } = studio;
  const filtered =
    filters.applied.status !== "all" || Boolean(filters.applied.query) || filters.applied.mine;
  const isPost = kind !== "page";
  const editor = hasLevel(viewer?.level, "editor");
  const current = { kind, status: filters.statusFilter, query: filters.query, mine: filters.mine };
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const postOptions = usePostOptions(isPost && taxonomyOpen);
  const setStatus = (next: StatusFilter) => {
    filters.setStatusFilter(next);
    void list.loadFirst({ ...current, status: next });
  };
  const setMine = (next: boolean) => {
    filters.setMine(next);
    void list.loadFirst({ ...current, mine: next });
  };
  // Pages have no authors, so only articles offer the filter; members only ever see their own.
  const mineToggle = isPost && editor && (
    <MineToggle checked={filters.mine} onCheckedChange={setMine} disabled={list.loading} />
  );
  const taxonomyButton = isPost && editor && (
    <Button
      variant="outline"
      className="rounded-full max-lg:size-10 max-lg:px-0"
      onClick={() => setTaxonomyOpen(true)}
      aria-label="分類與系列"
    >
      <FolderTree />
      <span className="max-lg:hidden">分類與系列</span>
    </Button>
  );

  return (
    <Page className="max-lg:pt-0 max-lg:pb-40">
      {editor && <KindTabs kind={kind} />}
      <PageHeader
        title={kindNames[kind]}
        description={descriptions[kind]}
        className="max-lg:mb-0"
        actions={
          listing.state === "ready" && (
            <div className="flex items-center gap-2 max-lg:hidden">
              {taxonomyButton}
              <Button
                className="rounded-full"
                data-tour="list-create"
                onClick={() => void actions.newDraft()}
                disabled={status.busy || list.loading}
              >
                <Plus />
                {createLabels[kind]}
              </Button>
            </div>
          )
        }
      />

      {listing.state === "SIGNED_OUT" ? (
        <ErrorState
          title="登入已逾時"
          description="重新登入後會回到這份清單。"
          action={
            <Button
              onClick={() => {
                studio.signIn.require(() => void list.loadFirst(filters.applied));
                studio.signIn.signIn();
              }}
            >
              <LogIn />
              重新登入
            </Button>
          }
        />
      ) : listing.state === "FORBIDDEN" ? (
        <ErrorState
          title="沒有這類內容的管理權限"
          description="你的帳號目前不能管理這類內容。如果剛調整過角色，請聯絡網站管理員。"
          action={
            <Button asChild variant="outline">
              <Link to="/workspace">回到總覽</Link>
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
          <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 mb-4 flex items-center gap-3 bg-background/90 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:border-b lg:border-border/60 lg:px-10">
            <FilterTabs
              label="篩選發布狀態"
              className="min-w-0 flex-1"
              value={filters.statusFilter}
              options={statusOptions}
              onChange={setStatus}
              onSearch={() => setSearchOpen(true)}
              filtered={Boolean(filters.applied.query)}
              trailing={
                <>
                  {mineToggle}
                  <span className="lg:hidden">{taxonomyButton}</span>
                </>
              }
            />
            <form
              className="relative w-64 min-w-0 max-lg:hidden"
              onSubmit={(event) => {
                event.preventDefault();
                void list.loadFirst(current);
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
                className="h-10 rounded-full bg-card pl-9"
              />
            </form>
          </div>
          <SignInAgainNotice signIn={studio.signIn} then="會繼續剛才的操作" className="mb-4" />
          {notice && (
            <Notice tone={notice.tone} className="mb-4">
              {notice.text}
            </Notice>
          )}
          <output aria-live="polite" className="sr-only">
            {list.loading ? "正在更新…" : list.error || `已載入 ${items.length} 筆`}
          </output>
          {list.error && !list.loading && (
            <Notice tone="error" className="mb-4">
              {list.error}
            </Notice>
          )}

          {items.length === 0 && list.loading ? (
            <ListSkeleton />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<FileText />}
              title={filtered ? "沒有符合條件的內容" : `還沒有${kindNames[kind]}`}
              description={
                filtered
                  ? filters.applied.mine
                    ? "試試其他關鍵字，或切到「全部」。"
                    : "試試其他關鍵字，或切換到「全部」。"
                  : "建立第一篇草稿，完成後再發布到公開網站。"
              }
              action={
                !filtered && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button onClick={() => void actions.newDraft()}>
                      <Plus />
                      {createLabels[kind]}
                    </Button>
                    {kind === "blog" && <TourLink id="post.write" />}
                  </div>
                )
              }
            />
          ) : (
            <PagedCardGrid
              label={`${kindNames[kind]}清單`}
              items={items}
              getKey={(entry) => entry.id}
              columns={{ base: 1, md: 2, xl: 3 }}
              gridClassName="md:grid-cols-2 xl:grid-cols-3"
              estimateRowHeight={150}
              restoreKey={`content:${JSON.stringify(filters.applied)}`}
              hasMore={Boolean(listing.nextCursor)}
              status={list.more}
              onLoadMore={() => list.loadMore()}
              onRetry={() => list.loadMore({ retry: true })}
              errorText="無法載入更多內容，請再試一次。"
              className={cn("transition-opacity", list.loading && "opacity-60")}
              renderItem={(entry) => (
                <div className="relative h-full">
                  <button
                    type="button"
                    disabled={status.busy || list.loading}
                    onClick={() => void actions.openItem(entry.kind, entry.id)}
                    className={cardClass}
                  >
                    <span className="flex min-h-6 items-center gap-2 pr-10 text-xs text-muted-foreground">
                      <time dateTime={entry.updatedAt} className="font-mono tabular-nums">
                        {formatTaipei(entry.updatedAt, "date")}
                      </time>
                      <span className="ml-auto flex items-center gap-1.5">
                        {entry.kind === "page" ? (
                          <StatusBadge status={entry.status} changes={entry.revision} />
                        ) : (
                          (["zh", "en"] as const).map((locale) => {
                            const version = entry.languages.find(
                              (language) => language.locale === locale,
                            );
                            return (
                              <LanguageStatus
                                key={locale}
                                locale={locale}
                                status={version?.status ?? null}
                                changes={version?.revision ?? false}
                              />
                            );
                          })
                        )}
                      </span>
                    </span>
                    <span className="line-clamp-2 text-[15px] leading-snug font-semibold text-pretty group-hover:text-primary sm:text-base">
                      {entry.title}
                    </span>
                    {entry.languages
                      .filter((version) => version.id !== entry.id)
                      .map((version) => (
                        <span
                          key={version.id}
                          lang={version.locale === "en" ? "en" : undefined}
                          className="-mt-1.5 line-clamp-1 text-[13px] text-muted-foreground"
                        >
                          {version.title}
                        </span>
                      ))}
                    <span className="mt-auto flex items-end gap-3">
                      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                        /{entry.locale ?? "zh"}/{kindPaths[kind]}/{entry.slug}
                      </span>
                      <ArrowUpRight
                        className="size-4 shrink-0 text-muted-foreground opacity-0 transition-[opacity,transform] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 max-lg:hidden"
                        aria-hidden
                      />
                    </span>
                  </button>
                  <div className="absolute top-2 right-2 sm:top-3 sm:right-3">
                    <DeletionActions label={`${entry.title}的選項`}>
                      {(entry.kind === "page"
                        ? [{ id: entry.id, locale: null }]
                        : entry.languages
                      ).map((language) => (
                        <DraftDeletion
                          key={language.id}
                          kind={entry.kind}
                          id={language.id}
                          menu={false}
                          trigger={
                            <DropdownMenuItem
                              variant="destructive"
                              className="min-h-11"
                              onSelect={(event) => event.preventDefault()}
                            >
                              <Trash2 aria-hidden />
                              {entry.kind === "page"
                                ? "刪除…"
                                : `刪除${language.locale === "en" ? " English" : "中文"}…`}
                            </DropdownMenuItem>
                          }
                          onComplete={actions.afterDeletion}
                        />
                      ))}
                    </DeletionActions>
                  </div>
                </div>
              )}
            />
          )}
          <FilterDock
            open={searchOpen}
            onOpenChange={setSearchOpen}
            title={`搜尋${kindNames[kind]}`}
            summary={list.loading ? "更新中…" : `${items.length} 筆`}
            query={filters.query}
            onQueryChange={filters.setQuery}
            onSubmit={() => void list.loadFirst(current)}
            placeholder="標題或網址"
            searchLabel={`搜尋${kindNames[kind]}`}
            filtered={Boolean(filters.applied.query)}
            onClear={() => {
              filters.setQuery("");
              void list.loadFirst({ ...current, query: "" });
            }}
            create={{
              label: createLabels[kind],
              onClick: () => void actions.newDraft(),
              disabled: status.busy || list.loading,
            }}
          />
        </section>
      )}
      {isPost && editor && (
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

/** One language of an article: 已發布 (with or without unpublished changes), 草稿, or not written yet. */
function LanguageStatus({
  locale,
  status,
  changes,
}: {
  locale: "zh" | "en";
  status: "DRAFT" | "PUBLISHED" | (string & {}) | null;
  changes: boolean;
}) {
  const label = status === "PUBLISHED" ? "已發布" : status ? "草稿" : "未建立";
  const published = status === "PUBLISHED";
  return (
    <span
      title={`${locale === "en" ? "English" : "中文"}：${label}${published && changes ? "，有未發布的變更" : ""}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        status === "PUBLISHED"
          ? "bg-success-soft text-success"
          : status
            ? "bg-muted text-muted-foreground"
            : "border border-dashed border-border text-muted-foreground",
      )}
    >
      <span className="font-semibold">{locale === "en" ? "EN" : "中"}</span>
      {label}
      {published && changes && (
        <span className="size-1.5 rounded-full bg-warning" aria-label="有未發布的變更" />
      )}
    </span>
  );
}

/** Kind switcher for small screens, where the sidebar is collapsed into the tab bar. */
function KindTabs({ kind }: { kind: ContentKind }) {
  return (
    <nav
      aria-label="內容類別"
      className="-mx-4 flex gap-1 overflow-x-auto no-scrollbar overflow-y-hidden border-b border-border px-4 lg:hidden"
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
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-32 rounded-2xl" />
      ))}
    </div>
  );
}
