import { publicationGroups } from "../lib/list-layout";
import { Compass, FlaskConical, Plus, Search } from "lucide-react";
import { useEffect, useEffectEvent } from "react";
import { AutoLoadRow } from "@ncku-hsulab/ui/auto-load-row";
import { Button } from "@ncku-hsulab/ui/button";
import { DropdownMenuItem } from "@ncku-hsulab/ui/dropdown-menu";
import { Footnote, Section } from "@ncku-hsulab/ui/list";
import { ListToolbar } from "@ncku-hsulab/ui/list-toolbar";
import { NavAddButton, NavMoreMenu } from "@ncku-hsulab/ui/nav-actions";
import { PageState, useRememberedCount } from "@ncku-hsulab/ui/loading";
import { EmptyState, Notice, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { useStartTour, useTourAvailable } from "@/features/tour/components/tour-provider";
import { SignInAgainNotice } from "@/features/workspace/components/sign-in-again";
import { crumbsFor } from "@/features/workspace/lib/nav";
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
/** Typing waits this long before asking the server. */
const SEARCH_DELAY = 280;

export function PublicationList({ admin }: { admin: PublicationAdmin }) {
  const { listing, filters, actions, loading, moreStatus, busy, notice, viewer } = admin;
  // Members list only their own outputs; editors choose what joins the public selection.
  const editor = hasLevel(viewer?.level, "editor");
  const tourAvailable = useTourAvailable("publication.add");
  const startTour = useStartTour();
  const items = listing.state === "ready" ? listing.items : [];
  const hasMore = listing.state === "ready" && Boolean(listing.nextCursor);
  const skeletonRows = useRememberedCount(
    "publications",
    listing.state === "ready" && !loading ? items.length : undefined,
    8,
  );
  const { applied } = filters;
  const filtered =
    Boolean(applied.query) ||
    applied.status !== "all" ||
    applied.type !== "all" ||
    applied.showcase !== "all" ||
    applied.mine;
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
  const typed = filters.query.trim();
  const searchTyped = useEffectEvent((query: string) => load({ query }));
  useEffect(() => {
    if (typed === applied.query) return;
    const timer = window.setTimeout(() => searchTyped(typed), SEARCH_DELAY);
    return () => window.clearTimeout(timer);
  }, [typed, applied.query]);

  const setMine = (next: boolean) => {
    filters.setMine(next);
    load({ mine: next });
  };
  // Someone else's paper is not under 「我的」; offer the wider search instead of a dead end.
  const searchEverything = editor && applied.mine && Boolean(applied.query);

  return (
    <>
      <PageHeader
        title="研究與成果"
        phoneTitle="bar"
        breadcrumbs={crumbsFor("publications")}
        info="發布後，作者的成員頁都看得到這筆成果；收錄後才會出現在公開成果頁。"
        refreshing={loading && items.length > 0}
        actions={
          <>
            <NavAddButton
              label="新增成果"
              tour="list-create"
              disabled={busy}
              onClick={() => void actions.create()}
            />
            {tourAvailable && (
              <NavMoreMenu label="研究與成果的選項">
                <DropdownMenuItem
                  className="min-h-11"
                  onSelect={() => startTour("publication.add")}
                >
                  <Compass aria-hidden />
                  帶我新增一次
                </DropdownMenuItem>
              </NavMoreMenu>
            )}
          </>
        }
      />
      <ListToolbar
        tour="publications-filters"
        className={
          editor
            ? "sm:grid-cols-[minmax(0,1fr)_13rem] sm:items-center sm:gap-x-3 sm:[&>ul]:col-span-full"
            : undefined
        }
        search={{
          value: filters.query,
          onChange: filters.setQuery,
          placeholder: "標題、作者、期刊或 DOI",
        }}
        scopes={
          editor
            ? {
                label: "範圍",
                value: filters.mine ? "mine" : "all",
                options: [
                  { value: "mine", label: "我的" },
                  { value: "all", label: "全部" },
                ],
                onChange: (scope) => setMine(scope === "mine"),
              }
            : undefined
        }
        filters={[
          {
            label: "類別",
            options: categories,
            value: filters.filterType,
            onChange: (next) => {
              filters.setFilterType(next as FilterType);
              load({ type: next as FilterType });
            },
          },
          {
            label: "發布狀態",
            options: statuses,
            value: filters.status,
            onChange: (next) => {
              filters.setStatus(next as Status);
              load({ status: next as Status });
            },
          },
          ...(editor
            ? [
                {
                  label: "公開成果收錄",
                  options: showcases,
                  value: filters.showcase,
                  onChange: (next: string) => {
                    filters.setShowcase(next as Showcase);
                    load({ showcase: next as Showcase });
                  },
                },
              ]
            : []),
        ]}
        sort={{
          value: filters.sort,
          options: publicationSorts.map((sort) => ({
            value: sort,
            label: publicationSortLabels[sort],
          })),
          onChange: (next) => {
            filters.setSort(next as PublicationSort);
            load({ sort: next as PublicationSort });
          },
        }}
      />
      <SignInAgainNotice signIn={admin.signIn} then="會繼續剛才的操作" className="mb-4" />
      {notice && (
        <Notice tone={notice.tone} className="mb-4">
          {notice.text}
        </Notice>
      )}
      <output aria-live="polite" className="sr-only">
        {loading ? "正在更新…" : `已載入 ${items.length} 筆`}
      </output>
      {/* One PageState for the placeholder, the empty state and the list, so either fades in. */}
      <PageState
        status={items.length === 0 && loading ? "loading" : "ready"}
        skeleton={<ListSkeleton variant="two-line" rows={skeletonRows} />}
      >
        {items.length === 0 && loading ? null : items.length === 0 ? (
          <EmptyState
            icon={<FlaskConical />}
            title={filtered ? "沒有符合的成果" : "還沒有研究成果"}
            info={
              searchEverything
                ? "目前只搜尋你列名的成果；別人的論文在「全部」裡。"
                : filtered
                  ? editor
                    ? "試試其他關鍵字或類別。"
                    : "這裡只列出把你關聯為作者的成果；公開網站上的論文若還沒關聯到你，請編輯或管理員協助。"
                  : "新增論文時可貼上 DOI，從 Crossref 帶入標題與作者。"
            }
            action={
              searchEverything ? (
                <Button className="rounded-full" onClick={() => setMine(false)}>
                  <Search aria-hidden />
                  搜尋全部成果
                </Button>
              ) : (
                !filtered && (
                  <Button
                    className="rounded-full"
                    disabled={busy}
                    onClick={() => void actions.create()}
                  >
                    <Plus aria-hidden />
                    新增成果
                  </Button>
                )
              )
            }
          />
        ) : (
          <div aria-busy={loading}>
            {publicationGroups(items, applied.sort).map(([year, entries]) => (
              <Section
                key={year ?? "all"}
                {...(year === null ? { label: "研究與成果" } : { caption: String(year) + " 年" })}
              >
                {entries.map((entry) => (
                  <PublicationRow
                    key={entry.id}
                    entry={entry}
                    admin={admin}
                    showYear={year === null}
                  />
                ))}
              </Section>
            ))}
            <AutoLoadRow
              className="mt-3"
              hasMore={hasMore}
              status={moreStatus}
              count={items.length}
              onLoad={() => void actions.loadMore()}
              onRetry={() => void actions.loadMore({ retry: true })}
              errorText="無法載入更多成果，請再試一次。"
            />
            {searchEverything && !hasMore && (
              <Footnote className="mt-3">
                只搜尋了你列名的成果。
                <button
                  type="button"
                  onClick={() => setMine(false)}
                  className="ml-1 font-medium text-(--link)"
                >
                  改搜尋全部
                </button>
              </Footnote>
            )}
          </div>
        )}
      </PageState>
    </>
  );
}
