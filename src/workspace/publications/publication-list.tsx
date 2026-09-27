import { ChevronRight, FlaskConical, Loader2, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateFab, EmptyState, Notice, Page, PageHeader } from "../shell/page";
import { Segmented } from "../segmented";
import { StatusBadge } from "../status-badge";
import {
  typeLabels,
  type FilterType,
  type PublicationAdmin,
  type Status,
} from "./use-publication-admin";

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

export function PublicationList({ admin }: { admin: PublicationAdmin }) {
  const { listing, filters, actions, loading, busy, notice } = admin;
  const items = listing.state === "ready" ? listing.items : [];
  const filtered =
    Boolean(filters.applied.query) ||
    filters.applied.status !== "all" ||
    filters.applied.type !== "all";
  return (
    <Page className="max-lg:pb-24">
      <PageHeader
        title="研究與成果"
        description="期刊與會議論文、研究方向、研究近況與計畫。發布後會出現在公開網站的成果頁。"
        actions={
          <Button className="max-lg:hidden" onClick={() => void actions.create()} disabled={busy}>
            <Plus />
            新增成果
          </Button>
        }
      />
      {notice && (
        <Notice tone={notice.tone} className="mb-4">
          {notice.text}
        </Notice>
      )}
      <div className="sticky top-14 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b border-border/60 bg-background/95 px-4 py-2.5 backdrop-blur sm:gap-3 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10 sm:flex-wrap">
        <Segmented
          label="成果類別"
          className="w-full sm:w-auto"
          value={filters.filterType}
          options={categories}
          onChange={(next) => {
            filters.setFilterType(next);
            void actions.loadFirst({ query: filters.query, status: filters.status, type: next });
          }}
        />
        <form
          className="relative min-w-0 flex-1 sm:max-w-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void actions.loadFirst({
              query: filters.query,
              status: filters.status,
              type: filters.filterType,
            });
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
            className="h-10 bg-card pl-9"
          />
        </form>
        <Segmented
          label="發布狀態"
          value={filters.status}
          options={statuses}
          onChange={(next) => {
            filters.setStatus(next);
            void actions.loadFirst({
              query: filters.query,
              status: next,
              type: filters.filterType,
            });
          }}
        />
        <output
          aria-live="polite"
          className="text-[13px] text-muted-foreground max-sm:sr-only sm:ml-auto"
        >
          {loading ? "正在更新…" : `已載入 ${items.length} 筆`}
        </output>
      </div>
      {items.length === 0 && loading ? (
        <div className="grid gap-2">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FlaskConical />}
          title={filtered ? "沒有符合條件的成果" : "還沒有研究成果"}
          description={
            filtered
              ? "試試其他關鍵字或類別。"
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
          className={cn(
            "divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-soft",
            loading && "opacity-60",
          )}
        >
          {items.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                disabled={busy || loading}
                onClick={() => void actions.openItem(entry.id)}
                className="group flex w-full items-start gap-4 px-4 py-4 text-left transition-colors hover:bg-accent/40 disabled:cursor-wait sm:px-5"
              >
                <span className="hidden w-12 shrink-0 pt-0.5 font-mono text-sm text-muted-foreground tabular-nums sm:block">
                  {entry.year}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-pretty group-hover:text-primary">
                    {entry.title}
                  </span>
                  <span className="mt-1 block truncate text-[13px] text-muted-foreground">
                    <span className="sm:hidden">{entry.year} · </span>
                    {[entry.venue, entry.progress, entry.doi].filter(Boolean).join(" · ") || "—"}
                  </span>
                  <span className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                      {typeLabels[entry.type]}
                    </span>
                    <StatusBadge status={entry.status} />
                  </span>
                </span>
                <ChevronRight className="mt-1 hidden size-4 shrink-0 text-muted-foreground sm:block" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {listing.state === "ready" && listing.nextCursor && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" disabled={loading} onClick={() => void actions.loadMore()}>
            {loading && <Loader2 className="animate-spin" />}
            載入更多
          </Button>
        </div>
      )}
      <CreateFab label="新增成果" disabled={busy} onClick={() => void actions.create()} />
    </Page>
  );
}
