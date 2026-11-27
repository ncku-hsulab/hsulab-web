import { ArrowUpRight, FlaskConical, Loader2, Plus, Search } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { EmptyState, Notice, Page, PageHeader } from "@/features/workspace/components/page-layout";
import {
  CardItem,
  cardClass,
  FilterDock,
  FilterTabs,
} from "@/features/workspace/components/list-toolbar";
import { Segmented } from "@/features/workspace/components/segmented";
import { StatusBadge } from "@/features/workspace/components/status-badge";
import { PublicationDeletion } from "./publication-deletion";
import { MineToggle } from "@/features/workspace/components/mine-toggle";
import { hasLevel } from "@/features/auth/lib/website-level";
import {
  typeLabels,
  type FilterType,
  type PublicationAdmin,
  type Showcase,
  type Status,
} from "@/features/publications/hooks/use-publication-admin";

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

export function PublicationList({ admin }: { admin: PublicationAdmin }) {
  const { listing, filters, actions, loading, busy, notice, switching, viewer } = admin;
  // Members list only their own outputs; editors choose what joins the public selection.
  const editor = hasLevel(viewer?.level, "editor");
  const [searchOpen, setSearchOpen] = useState(false);
  const items = listing.state === "ready" ? listing.items : [];
  const filtered =
    Boolean(filters.applied.query) ||
    filters.applied.status !== "all" ||
    filters.applied.type !== "all" ||
    filters.applied.showcase !== "all" ||
    filters.applied.mine;
  const searched =
    Boolean(filters.applied.query) ||
    filters.applied.status !== "all" ||
    filters.applied.showcase !== "all";
  const load = (
    next: Partial<{
      query: string;
      status: Status;
      type: FilterType;
      showcase: Showcase;
      mine: boolean;
    }>,
  ) =>
    void actions.loadFirst({
      query: filters.query,
      status: filters.status,
      type: filters.filterType,
      showcase: filters.showcase,
      mine: filters.mine,
      ...next,
    });
  const setShowcase = (next: Showcase) => {
    filters.setShowcase(next);
    load({ showcase: next });
  };
  const setStatus = (next: Status) => {
    filters.setStatus(next);
    load({ status: next });
  };
  const mineToggle = (
    <MineToggle
      checked={filters.mine}
      disabled={loading}
      onCheckedChange={(next) => {
        filters.setMine(next);
        load({ mine: next });
      }}
    />
  );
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
        className="sticky top-14 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-3 bg-background/90 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:border-b lg:border-border/60 lg:px-10"
      >
        <FilterTabs
          label="成果類別"
          className="w-full"
          value={filters.filterType}
          options={categories}
          onChange={(next) => {
            filters.setFilterType(next);
            load({ type: next });
          }}
          onSearch={() => setSearchOpen(true)}
          filtered={searched}
          trailing={editor && <span className="lg:hidden">{mineToggle}</span>}
        />
        <form
          className="relative min-w-0 max-lg:hidden lg:max-w-80 lg:flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            load({});
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={filters.query}
            onChange={(event) => filters.setQuery(event.target.value)}
            placeholder="搜尋標題或 DOI"
            aria-label="搜尋標題、摘要、進度、期刊或 DOI"
            maxLength={100}
            className="h-10 rounded-full bg-card pl-9"
          />
        </form>
        <Segmented
          label="發布狀態"
          className="max-lg:hidden"
          value={filters.status}
          options={statuses}
          onChange={setStatus}
        />
        {editor && (
          <Segmented
            label="公開成果收錄"
            className="max-lg:hidden"
            value={filters.showcase}
            options={showcases}
            onChange={setShowcase}
          />
        )}
        {editor && <span className="ml-auto max-lg:hidden">{mineToggle}</span>}
      </div>
      {notice && (
        <Notice tone={notice.tone} className="mb-4">
          {notice.text}
        </Notice>
      )}
      <output aria-live="polite" className="sr-only">
        {loading ? "正在更新…" : `已載入 ${items.length} 筆`}
      </output>
      {items.length === 0 && loading ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-32 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FlaskConical />}
          title={filtered ? "沒有符合條件的成果" : "還沒有研究成果"}
          description={
            filtered
              ? filters.applied.mine
                ? "試試其他關鍵字或類別，或關閉「只看我的」。"
                : "試試其他關鍵字或類別。"
              : "新增論文時可貼上 DOI，從 Crossref 帶入標題與作者。"
          }
          action={
            !filtered && (
              <Button onClick={() => void actions.create()}>
                <Plus />
                新增成果
              </Button>
            )
          }
        />
      ) : (
        <ul
          aria-busy={loading}
          className={cn("grid gap-3 transition-opacity lg:grid-cols-2", loading && "opacity-60")}
        >
          {items.map((entry, index) => (
            <CardItem key={entry.id} index={index}>
              <div className="relative h-full">
                <button
                  type="button"
                  disabled={busy || loading}
                  onClick={() => void actions.openItem(entry.id)}
                  className={cn(cardClass, "pb-14 sm:pb-15")}
                >
                  <span className="flex min-h-6 items-center gap-2 pr-10 text-xs text-muted-foreground">
                    <span className="font-mono tabular-nums">{entry.year}</span>
                    <span aria-hidden>·</span>
                    <span>{typeLabels[entry.type]}</span>
                    <span className="ml-auto">
                      <StatusBadge status={entry.status} />
                    </span>
                  </span>
                  <span className="line-clamp-3 text-[15px] leading-snug font-semibold text-pretty group-hover:text-primary sm:text-base">
                    {entry.title}
                  </span>
                  <span className="mt-auto flex items-end gap-3">
                    <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">
                      {[entry.venue, entry.progress, entry.doi].filter(Boolean).join(" · ") || "—"}
                    </span>
                    <ArrowUpRight
                      className="size-4 shrink-0 text-muted-foreground opacity-0 transition-[opacity,transform] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 max-lg:hidden"
                      aria-hidden
                    />
                  </span>
                </button>
                <div className="absolute right-4 bottom-3 left-4 flex items-center gap-2.5 sm:right-5 sm:bottom-4 sm:left-5">
                  {editor ? (
                    <>
                      <Switch
                        id={`showcase-${entry.id}`}
                        checked={entry.showcased}
                        disabled={switching.has(entry.id) || loading}
                        onCheckedChange={(next) => void actions.changeShowcase(entry, next)}
                      />
                      <label
                        htmlFor={`showcase-${entry.id}`}
                        className="cursor-pointer text-[13px] text-muted-foreground select-none"
                      >
                        收錄至公開成果
                        {entry.showcased && entry.status === "DRAFT" && (
                          <span className="text-muted-foreground/80"> · 發布後顯示</span>
                        )}
                      </label>
                      {switching.has(entry.id) && (
                        <Loader2
                          className="size-3.5 animate-spin text-muted-foreground"
                          aria-hidden
                        />
                      )}
                    </>
                  ) : (
                    <span className="text-[13px] text-muted-foreground">
                      {entry.showcased ? "已收錄至公開成果" : "未收錄，只在作者的成員頁"}
                    </span>
                  )}
                </div>
                <div className="absolute top-2 right-2 sm:top-3 sm:right-3">
                  <PublicationDeletion
                    label={entry.title}
                    id={entry.id}
                    onComplete={actions.afterDeletion}
                  />
                </div>
              </div>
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
        title="搜尋成果"
        summary={loading ? "更新中…" : `${items.length} 筆`}
        query={filters.query}
        onQueryChange={filters.setQuery}
        onSubmit={() => load({})}
        placeholder="標題、期刊或 DOI"
        searchLabel="搜尋標題、摘要、進度、期刊或 DOI"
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
