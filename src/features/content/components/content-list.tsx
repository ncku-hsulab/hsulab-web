import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { Link } from "@tanstack/react-router";
import { FolderTree, LogIn, Plus } from "lucide-react";
import { AutoLoadRow } from "@ncku-hsulab/ui/auto-load-row";
import { Button } from "@ncku-hsulab/ui/button";
import { DropdownMenuItem } from "@ncku-hsulab/ui/dropdown-menu";
import { useRowSizes } from "@ncku-hsulab/ui/hooks/use-row-sizes";
import { contentScrollTop, scrollContentTo, SCROLL_ROOT_ID } from "@ncku-hsulab/ui/lib/scroll-root";
import { NavigationRow, sectionSurface } from "@ncku-hsulab/ui/list";
import { ListToolbar } from "@ncku-hsulab/ui/list-toolbar";
import { NavAddButton, NavMoreMenu } from "@ncku-hsulab/ui/nav-actions";
import { currentEntryKey } from "@ncku-hsulab/ui/navigation/history";
import { DataState, EmptyState, Notice, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { StatusBadge } from "@ncku-hsulab/ui/status-badge";
import { SwipeRow } from "@ncku-hsulab/ui/swipe-row";
import { VirtualList } from "@ncku-hsulab/ui/virtual-list";
import { cn } from "@/lib/utils";
import {
  kindNames,
  kindPaths,
  type ContentKind,
  type ContentStudio,
  type StatusFilter,
} from "@/features/content/hooks/use-content-studio";
import { hasLevel } from "@/features/auth/lib/website-level";
import { TourLink } from "@/features/tour/components/tour-link";
import { SignInAgainNotice } from "@/features/workspace/components/sign-in-again";
import { formatTaipei, taipeiParts } from "@/features/workspace/lib/format-date";
import { crumbsFor } from "@/features/workspace/lib/nav";
import { useDraftDeletion } from "./draft-deletion";
import { usePostOptions } from "./post-settings";
import { TaxonomyManager } from "./taxonomy-manager";

type Entry = ContentStudio["items"][number];

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "DRAFT", label: "草稿" },
  { value: "PUBLISHED", label: "已發布" },
];
const scopeOptions = [
  { value: "mine", label: "我的" },
  { value: "all", label: "全部" },
] as const;

const descriptions: Record<ContentKind, string> = {
  blog: "文章與研究紀錄，發布後出現在公開部落格。",
  news: "實驗室公告與近期動態，依發布時間排列。",
  page: "規則、介紹等常設內容；可設為僅成員可見。",
};
const addLabels: Record<ContentKind, string> = {
  blog: "新增文章",
  news: "新增消息",
  page: "新增頁面",
};

/** Blog, news or custom pages: a searchable, paged list; a row opens the editor. */
export function ContentList({ studio }: { studio: ContentStudio }) {
  const { kind, listing, items, filters, list, status, actions, notice, viewer } = studio;
  const isPost = kind !== "page";
  const editor = hasLevel(viewer?.level, "editor");
  const current = { kind, status: filters.statusFilter, query: filters.query, mine: filters.mine };
  // 我的 is where the list starts, not a filter the reader set.
  const filtered = filters.applied.status !== "all" || Boolean(filters.applied.query);
  const onlyMine = filters.applied.mine && isPost && editor;
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  const postOptions = usePostOptions(isPost && taxonomyOpen);
  const restoreKey = `content:${JSON.stringify(filters.applied)}`;
  const memory = useRowSizes(restoreKey);
  const ready = listing.state === "ready";
  const hasMore = ready && Boolean(listing.nextCursor);
  useReturnPosition(restoreKey, {
    count: items.length,
    hasMore,
    status: list.more,
    loadMore: () => list.loadMore(),
  });

  // Search as you type; the list follows a moment after the last key.
  const runSearch = useEffectEvent((query: string) => void list.loadFirst({ ...current, query }));
  useEffect(() => {
    if (filters.query === filters.applied.query) return;
    const timer = window.setTimeout(() => runSearch(filters.query), 300);
    return () => window.clearTimeout(timer);
  }, [filters.query, filters.applied.query]);

  const setStatus = (next: string) => {
    const value = next as StatusFilter;
    filters.setStatusFilter(value);
    void list.loadFirst({ ...current, status: value });
  };
  const setMine = (next: boolean) => {
    filters.setMine(next);
    void list.loadFirst({ ...current, mine: next });
  };
  const create = () => void actions.newDraft();
  const busy = status.busy || list.loading;

  return (
    <>
      <PageHeader
        title={kindNames[kind]}
        info={descriptions[kind]}
        breadcrumbs={crumbsFor(kind)}
        refreshing={ready && list.loading && items.length > 0}
        actions={
          ready && (
            <>
              <NavAddButton
                label={addLabels[kind]}
                tour="list-create"
                onClick={create}
                disabled={busy}
              />
              {isPost && editor && (
                <NavMoreMenu label={`${kindNames[kind]}的選項`}>
                  <DropdownMenuItem className="min-h-11" onSelect={() => setTaxonomyOpen(true)}>
                    <FolderTree aria-hidden />
                    分類與系列
                  </DropdownMenuItem>
                </NavMoreMenu>
              )}
            </>
          )
        }
      />

      {listing.state === "SIGNED_OUT" ? (
        <EmptyState
          title="登入已逾時"
          info="重新登入後會回到這份清單。"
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
        <EmptyState
          title="沒有管理這類內容的權限"
          info="如果剛調整過角色，請聯絡網站管理員。"
          action={
            <Button asChild variant="outline">
              <Link to="/workspace">回到總覽</Link>
            </Button>
          }
        />
      ) : listing.state !== "ready" ? (
        <DataState
          status={list.loading ? "loading" : "error"}
          message="內容暫時無法讀取"
          onRetry={() => void list.loadFirst(filters.applied)}
        />
      ) : (
        <>
          <ListToolbar
            search={{
              value: filters.query,
              onChange: filters.setQuery,
              placeholder: "搜尋標題或網址",
            }}
            filters={[
              {
                label: "狀態",
                options: statusOptions,
                value: filters.statusFilter,
                onChange: setStatus,
              },
            ]}
            // Pages have no authors, so only articles offer the scope; members only ever see
            // their own.
            scopes={
              isPost && editor
                ? {
                    label: "顯示範圍",
                    value: filters.mine ? "mine" : "all",
                    options: scopeOptions,
                    onChange: (next) => {
                      if (!list.loading) setMine(next === "mine");
                    },
                  }
                : undefined
            }
          />
          <SignInAgainNotice signIn={studio.signIn} then="會繼續剛才的操作" className="mb-4" />
          {notice && (
            <Notice tone={notice.tone} className="mb-4">
              {notice.text}
            </Notice>
          )}
          {list.error && !list.loading && (
            <Notice tone="error" className="mb-4">
              {list.error}
            </Notice>
          )}
          <output aria-live="polite" className="sr-only">
            {list.loading ? "正在更新…" : list.error || `已載入 ${items.length} 筆`}
          </output>

          {items.length === 0 && list.loading ? (
            <DataState status="loading" onRetry={() => undefined} />
          ) : items.length === 0 ? (
            <EmptyState
              title={
                filtered
                  ? "沒有符合條件的內容"
                  : onlyMine
                    ? `還沒有你寫的${kindNames[kind]}`
                    : `還沒有${kindNames[kind]}`
              }
              info={
                filtered
                  ? "試試其他關鍵字或狀態。"
                  : onlyMine
                    ? "切到「全部」看其他人寫的。"
                    : "先存成草稿，完成後再發布到公開網站。"
              }
              action={
                filtered ? undefined : kind === "blog" ? (
                  <TourLink id="post.write" />
                ) : (
                  <Button variant="outline" onClick={create}>
                    <Plus />
                    {addLabels[kind]}
                  </Button>
                )
              }
            />
          ) : (
            <div
              aria-busy={list.loading}
              className={cn("transition-opacity", list.loading && "opacity-60")}
            >
              <VirtualList
                items={items}
                getKey={(entry) => `${entry.kind}:${entry.id}`}
                estimateSize={kind === "news" ? 92 : 68}
                label={`${kindNames[kind]}，已載入 ${items.length} 筆`}
                complete={!hasMore}
                handle={memory.handle}
                initialSizes={memory.initialSizes}
                className={sectionSurface}
                itemClassName="min-w-0"
                renderItem={(entry) => (
                  <ContentRow
                    entry={entry}
                    disabled={busy}
                    onOpen={() => void actions.openItem(entry.kind, entry.id)}
                    onDeleted={() => actions.afterListDeletion(entry)}
                  />
                )}
              />
              <AutoLoadRow
                className="mt-3"
                hasMore={hasMore}
                status={list.more}
                count={items.length}
                onLoad={() => list.loadMore()}
                onRetry={() => list.loadMore({ retry: true })}
                errorText="無法載入更多內容，請再試一次。"
              />
            </div>
          )}
        </>
      )}
      {isPost && editor && (
        <TaxonomyManager
          open={taxonomyOpen}
          onOpenChange={setTaxonomyOpen}
          options={postOptions.options}
          onChanged={postOptions.reload}
        />
      )}
    </>
  );
}

const rowNames = { blog: "文章", news: "消息", page: "頁面" } as const;

/**
 * One item, read like an announcement (DESIGN.md §3): the title, then a line or two of its text
 * (news) or one muted line (blog: its text; pages: the address), the date on the right. Who
 * wrote it, the category and the rest are in the editor. Off-normal states only: 草稿, changes
 * not yet published, per language when there are two.
 *
 * Swiping (or the trash button on hover) deletes after the same impact review as the editor's
 * 刪除…; a cancelled review keeps the row. The list already draws the `li`, so the swipe row's
 * own `li` sits in a presentational list.
 */
function ContentRow({
  entry,
  disabled,
  onOpen,
  onDeleted,
}: {
  entry: Entry;
  disabled: boolean;
  onOpen: () => void;
  onDeleted: () => void | Promise<void>;
}) {
  const deletion = useDraftDeletion(entry.kind, entry.id, onDeleted);
  const subtitle =
    entry.kind === "page" ? (
      <span className="block truncate font-mono text-[12px]">
        /{entry.locale ?? "zh"}/{kindPaths[entry.kind]}/{entry.slug}
      </span>
    ) : entry.excerpt ? (
      <span className={entry.kind === "news" ? "line-clamp-2" : "line-clamp-1"}>
        {entry.excerpt}
      </span>
    ) : undefined;
  return (
    <ul role="none" className="contents" onClickCapture={reviewFirst(deletion.start)}>
      <SwipeRow
        name={`${rowNames[entry.kind]}：${entry.title}`}
        inset={16}
        onDelete={deletion.start}
      >
        <NavigationRow
          as="div"
          onClick={onOpen}
          disabled={disabled}
          title={entry.title}
          badges={<States entry={entry} />}
          subtitle={subtitle}
          value={
            <time dateTime={entry.updatedAt} className="text-[13px] tabular-nums">
              {shortDate(entry.updatedAt)}
            </time>
          }
        />
      </SwipeRow>
      {/* Outside the row: the review's taps must not reach the row's swipe handlers. */}
      {deletion.dialogs}
    </ul>
  );
}

/**
 * Deleting here asks first, so 刪除 opens the review instead of sliding the row away. Works
 * around two things in `SwipeRow` (@ncku-hsulab/ui 0.1.3), which assumes an undoable delete:
 * its trash button (pointer devices) slides the row out before `onDelete`, and a tap on the
 * revealed 刪除 is taken by the open row as "close" and never reaches the button. Captured
 * above the row: the trash button opens the review only; the revealed 刪除 opens it and lets
 * the row close. A full swipe still goes through `onDelete`. Drop once the package can confirm.
 */
function reviewFirst(review: () => void) {
  return (event: MouseEvent<HTMLElement>) => {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    if (!button || !event.currentTarget.contains(button)) return;
    if (button.hasAttribute("data-delete")) {
      event.preventDefault();
      event.stopPropagation();
      review();
    } else if (button.closest("[aria-hidden]") && button.textContent?.trim() === "刪除") {
      review();
    }
  };
}

/** 12/6 this year, 2025/12/6 before it (Taipei time). */
function shortDate(iso: string) {
  const day = taipeiParts(iso);
  return day.year === taipeiParts(new Date()).year
    ? `${day.month}/${day.day}`
    : formatTaipei(iso, "date");
}

function States({ entry }: { entry: Entry }) {
  const versions: { locale: "zh" | "en" | null; status: string; revision: boolean }[] =
    entry.kind === "page"
      ? [{ locale: null, status: entry.status, revision: entry.revision }]
      : entry.languages;
  const both = versions.length > 1;
  type Badge = { key: string; label: string; tone: "neutral" | "warn" };
  const badges = versions.flatMap((version): Badge[] => {
    const prefix = both && version.locale ? (version.locale === "en" ? "EN " : "中 ") : "";
    if (version.status !== "PUBLISHED")
      return [{ key: `${version.locale}-draft`, label: `${prefix}草稿`, tone: "neutral" }];
    if (version.revision)
      return [{ key: `${version.locale}-rev`, label: `${prefix}未發布變更`, tone: "warn" }];
    return [];
  });
  if (badges.length === 0) return null;
  return (
    <>
      {badges.map((badge) => (
        <StatusBadge key={badge.key} label={badge.label} tone={badge.tone} />
      ))}
    </>
  );
}

/** In memory only, per list and history entry: a reload starts at the top. */
const savedPositions = new Map<string, { count: number; top: number }>();
/** Coming back fills at most this many items again before returning to the spot. */
const RESTORE_LIMIT = 400;

/**
 * Closing the editor (or Back) brings the reader to the same place in the list: the items shown
 * before are loaded again, then the content area returns to where it was.
 */
function useReturnPosition(
  name: string,
  {
    count,
    hasMore,
    status,
    loadMore,
  }: { count: number; hasMore: boolean; status: string; loadMore: () => void },
) {
  const [key] = useState(() => `${name}@${currentEntryKey()}`);
  const [pending, setPending] = useState(() => savedPositions.get(key) ?? null);
  const top = useRef(0);
  const shown = useRef(count);
  useEffect(() => {
    shown.current = count;
  }, [count]);

  // Where the reader is while the list is on screen.
  useEffect(() => {
    const scroller = document.getElementById(SCROLL_ROOT_ID);
    if (!scroller) return;
    const track = () => {
      top.current = contentScrollTop();
    };
    track();
    scroller.addEventListener("scroll", track, { passive: true });
    return () => scroller.removeEventListener("scroll", track);
  }, []);
  useLayoutEffect(
    () => () => {
      savedPositions.delete(key);
      savedPositions.set(key, { count: shown.current, top: top.current });
      while (savedPositions.size > 20) savedPositions.delete(savedPositions.keys().next().value!);
    },
    [key],
  );

  const more = useEffectEvent(loadMore);
  useEffect(() => {
    if (!pending) return;
    const wanted = Math.min(pending.count, RESTORE_LIMIT);
    if (count < wanted && hasMore && status === "idle") return more();
    if (count < wanted && hasMore && status === "loading") return;
    const frame = requestAnimationFrame(() => {
      scrollContentTo(pending.top);
      setPending(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pending, count, hasMore, status]);
}
