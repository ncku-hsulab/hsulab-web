import { ArrowDownUp, FlaskConical, ListFilter, Plus, Search, X } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, Notice, Page, PageHeader } from "@/features/workspace/components/page-layout";
import { TourLink } from "@/features/tour/components/tour-link";
import { SignInAgainNotice } from "@/features/workspace/components/sign-in-again";
import { FilterDock, FilterTabs } from "@/features/workspace/components/list-toolbar";
import { PagedCardGrid } from "@/features/workspace/components/paged-card-grid";
import { Segmented } from "@/features/workspace/components/segmented";
import { MineToggle } from "@/features/workspace/components/mine-toggle";
import { hasLevel } from "@/features/auth/lib/website-level";
import {
  typeLabels,
  type FilterType,
  type PublicationAdmin,
  type Showcase,
  type Status,
} from "@/features/publications/hooks/use-publication-admin";
import {
  publicationSortLabels,
  publicationSorts,
  type PublicationFilters,
  type PublicationSort,
} from "@/features/publications/lib/publication-list-params";
import { PublicationRow } from "./publication-row";

const categories: { value: FilterType; label: string }[] = [
  { value: "all", label: "全部" },
  ...(Object.entries(typeLabels) as [keyof typeof typeLabels, string][]).map(([value, label]) => ({
    value,
    label,
  })),
];
const statuses: { value: Status; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "DRAFT", label: "草稿" },
  { value: "PUBLISHED", label: "已發布" },
];
const showcases: { value: Showcase; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "yes", label: "已收錄" },
  { value: "no", label: "未收錄" },
];
const searchLabel = "搜尋標題、作者、期刊或 DOI";
/** Typing waits this long before asking the server. */
const SEARCH_DELAY = 280;

/** Sort order in a small menu; the button names the current order on wide screens. */
function SortMenu({
  value,
  onChange,
  compact,
}: {
  value: PublicationSort;
  onChange: (sort: PublicationSort) => void;
  compact?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={`排序：${publicationSortLabels[value]}`}
          className={cn(
            "h-10 shrink-0 rounded-full text-[13px] text-muted-foreground hover:text-foreground",
            compact ? "size-10 p-0" : "px-3.5",
          )}
        >
          <ArrowDownUp aria-hidden />
          {!compact && publicationSortLabels[value]}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          排序
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => onChange(next as PublicationSort)}
        >
          {publicationSorts.map((sort) => (
            <DropdownMenuRadioItem key={sort} value={sort} className="min-h-10">
              {publicationSortLabels[sort]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Wide screens: publishing state and the public selection, less used than type and search. */
function FilterMenu({
  status,
  onStatus,
  showcase,
  onShowcase,
}: {
  status: Status;
  onStatus: (status: Status) => void;
  /** Null for members, who do not choose the public selection. */
  showcase: Showcase | null;
  onShowcase: (showcase: Showcase) => void;
}) {
  const active = [
    status !== "all" && statuses.find((option) => option.value === status)?.label,
    showcase && showcase !== "all" && showcases.find((option) => option.value === showcase)?.label,
  ].filter(Boolean);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={active.length ? `篩選：${active.join("、")}` : "篩選"}
          className={cn(
            "h-10 shrink-0 rounded-full px-3.5 text-[13px]",
            active.length
              ? "bg-accent text-accent-foreground hover:bg-accent"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <ListFilter aria-hidden />
          {active.length ? active.join("・") : "篩選"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          發布狀態
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={status} onValueChange={(next) => onStatus(next as Status)}>
          {statuses.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value} className="min-h-10">
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {showcase && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              公開成果收錄
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={showcase}
              onValueChange={(next) => onShowcase(next as Showcase)}
            >
              {showcases.map((option) => (
                <DropdownMenuRadioItem key={option.value} value={option.value} className="min-h-10">
                  {option.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PublicationList({ admin }: { admin: PublicationAdmin }) {
  const { listing, filters, actions, loading, moreStatus, busy, notice, viewer } = admin;
  // Members list only their own outputs; editors choose what joins the public selection.
  const editor = hasLevel(viewer?.level, "editor");
  const [searchOpen, setSearchOpen] = useState(false);
  const items = listing.state === "ready" ? listing.items : [];
  const { applied } = filters;
  const filtered =
    Boolean(applied.query) ||
    applied.status !== "all" ||
    applied.type !== "all" ||
    applied.showcase !== "all" ||
    applied.mine;
  const searched = Boolean(applied.query) || applied.status !== "all" || applied.showcase !== "all";
  const load = (next: Partial<PublicationFilters>) =>
    void actions.loadFirst({
      query: filters.query,
      status: filters.status,
      type: filters.filterType,
      showcase: filters.showcase,
      mine: filters.mine,
      sort: filters.sort,
      ...next,
    });

  // Results follow the search box as the reader types (a name is often enough).
  // Only typing schedules this; other filters load on their own change.
  const typed = filters.query.trim();
  const searchTyped = useEffectEvent((query: string) => load({ query }));
  useEffect(() => {
    if (typed === applied.query) return;
    const timer = window.setTimeout(() => searchTyped(typed), SEARCH_DELAY);
    return () => window.clearTimeout(timer);
  }, [typed, applied.query]);

  const setShowcase = (next: Showcase) => {
    filters.setShowcase(next);
    load({ showcase: next });
  };
  const setStatus = (next: Status) => {
    filters.setStatus(next);
    load({ status: next });
  };
  const setSort = (next: PublicationSort) => {
    filters.setSort(next);
    load({ sort: next });
  };
  const setMine = (next: boolean) => {
    filters.setMine(next);
    load({ mine: next });
  };
  const clearSearch = () => {
    filters.setQuery("");
    load({ query: "" });
  };
  const mineToggle = (
    <MineToggle checked={filters.mine} disabled={loading} onCheckedChange={setMine} />
  );
  // Someone else's paper is not under 「我的」; offer the wider search instead of a dead end.
  const searchEverything = editor && applied.mine && Boolean(applied.query);

  return (
    <Page className="max-lg:pt-0 max-lg:pb-40">
      <PageHeader
        title="研究與成果"
        description="發布後，作者的成員頁都看得到這筆成果；打開「收錄」才會出現在公開成果頁。"
        className="max-lg:mb-0"
        actions={
          <Button
            className="max-lg:hidden"
            data-tour="list-create"
            onClick={() => void actions.create()}
            disabled={busy}
          >
            <Plus />
            新增成果
          </Button>
        }
      />
      <div
        data-tour="publications-filters"
        className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 mb-3 grid gap-2 bg-background/90 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10"
      >
        {/* Wide screens: search first, since finding one paper is the common task. */}
        <div className="flex items-center gap-2 max-lg:hidden">
          <search className="relative min-w-0 flex-1 lg:max-w-xl">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                load({ query: typed });
              }}
            >
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                type="search"
                value={filters.query}
                onChange={(event) => filters.setQuery(event.target.value)}
                placeholder="標題、作者、期刊或 DOI"
                aria-label={searchLabel}
                maxLength={100}
                className="h-10 w-full rounded-full bg-card pr-10 pl-10 text-sm shadow-soft outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring/40 [&::-webkit-search-cancel-button]:hidden"
              />
              {filters.query && (
                <button
                  type="button"
                  aria-label="清除搜尋"
                  onClick={clearSearch}
                  className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
            </form>
          </search>
          {editor && mineToggle}
          <FilterMenu
            status={filters.status}
            onStatus={setStatus}
            showcase={editor ? filters.showcase : null}
            onShowcase={setShowcase}
          />
          <SortMenu value={filters.sort} onChange={setSort} />
        </div>
        {/* Phones: scope and order get their own row, so the type tabs keep the width. */}
        {editor && (
          <div className="flex items-center justify-between gap-2 lg:hidden">
            {mineToggle}
            <SortMenu value={filters.sort} onChange={setSort} />
          </div>
        )}
        <div className="flex min-w-0 items-center gap-3">
          <FilterTabs
            label="成果類別"
            className="min-w-0 flex-1 lg:-ml-1"
            value={filters.filterType}
            options={categories}
            onChange={(next) => {
              filters.setFilterType(next);
              load({ type: next });
            }}
            onSearch={() => setSearchOpen(true)}
            filtered={searched}
            trailing={
              !editor && (
                <span className="lg:hidden">
                  <SortMenu value={filters.sort} onChange={setSort} compact />
                </span>
              )
            }
          />
        </div>
      </div>
      <SignInAgainNotice signIn={admin.signIn} then="會繼續剛才的操作" className="mb-4" />
      {notice && (
        <Notice tone={notice.tone} className="mb-4">
          {notice.text}
        </Notice>
      )}
      <output aria-live="polite" className="sr-only">
        {loading ? "正在更新…" : `已載入 ${items.length} 筆`}
      </output>
      {items.length === 0 && loading ? (
        <div className="grid gap-3">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FlaskConical />}
          title={filtered ? "沒有符合條件的成果" : "還沒有研究成果"}
          description={
            searchEverything
              ? "目前只搜尋你列名的成果；別人的論文在「全部」裡。"
              : filtered
                ? editor
                  ? "試試其他關鍵字或類別。"
                  : "這裡只列出已把你關聯為作者的成果；公開網站上的論文若還沒關聯到你，請編輯或管理員協助。"
                : "新增論文時可貼上 DOI，從 Crossref 帶入標題與作者。"
          }
          action={
            searchEverything ? (
              <Button onClick={() => setMine(false)}>
                <Search />
                在全部成果中搜尋
              </Button>
            ) : (
              !filtered && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button onClick={() => void actions.create()}>
                    <Plus />
                    新增成果
                  </Button>
                  <TourLink id="publication.add" />
                </div>
              )
            )
          }
        />
      ) : (
        <>
          <PagedCardGrid
            label="研究與成果"
            items={items}
            getKey={(entry) => entry.id}
            columns={{ base: 1 }}
            gridClassName="grid-cols-1"
            estimateRowHeight={150}
            restoreKey={`publications:${JSON.stringify(applied)}`}
            hasMore={listing.state === "ready" && Boolean(listing.nextCursor)}
            status={moreStatus}
            onLoadMore={() => actions.loadMore()}
            onRetry={() => actions.loadMore({ retry: true })}
            errorText="無法載入更多成果，請再試一次。"
            className={cn("transition-opacity", loading && "opacity-60")}
            renderItem={(entry) => <PublicationRow entry={entry} admin={admin} />}
          />
          {searchEverything && listing.state === "ready" && !listing.nextCursor && (
            <p className="mt-6 text-center text-[13px] text-muted-foreground">
              只搜尋了你列名的成果。
              <button
                type="button"
                onClick={() => setMine(false)}
                className="ml-1 inline-flex items-center gap-1 font-medium text-foreground underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
              >
                <Search className="size-3.5" aria-hidden />
                改搜尋全部成果
              </button>
            </p>
          )}
        </>
      )}
      <FilterDock
        open={searchOpen}
        onOpenChange={setSearchOpen}
        title="搜尋成果"
        summary={loading ? "更新中…" : `${items.length} 筆`}
        query={filters.query}
        onQueryChange={filters.setQuery}
        onSubmit={() => load({ query: typed })}
        placeholder="標題、作者、期刊或 DOI"
        searchLabel={searchLabel}
        filtered={searched}
        onClear={() => {
          filters.setQuery("");
          filters.setStatus("all");
          filters.setShowcase("all");
          load({ query: "", status: "all", showcase: "all" });
        }}
        create={{ label: "新增成果", onClick: () => void actions.create(), disabled: busy }}
      >
        <Segmented
          label="發布狀態"
          className="w-full [&>button]:flex-1"
          value={filters.status}
          options={statuses}
          onChange={setStatus}
        />
        {editor && (
          <Segmented
            label="公開成果收錄"
            className="w-full [&>button]:flex-1"
            value={filters.showcase}
            options={showcases}
            onChange={setShowcase}
          />
        )}
      </FilterDock>
    </Page>
  );
}
