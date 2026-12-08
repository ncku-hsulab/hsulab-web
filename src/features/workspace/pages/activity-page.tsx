import { useState } from "react";
import { History } from "lucide-react";
import { AutoLoadRow } from "@ncku-hsulab/ui/auto-load-row";
import { sectionSurface } from "@ncku-hsulab/ui/list";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { VirtualList } from "@ncku-hsulab/ui/virtual-list";
import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { listActivity } from "@/features/workspace/server/activity.functions";
import { ActivityRow, type ActivityEvent } from "@/features/workspace/components/activity-list";
import { crumbsFor } from "@/features/workspace/lib/nav";
import { useLoaderSeed } from "@/hooks/use-loader-seed";
import { useNextPage } from "@/hooks/use-next-page";

type Summary = NonNullable<WorkspaceSummary["summary"]>;

/**
 * Content and member changes of the last 60 days, newest first. The first page comes with the
 * workspace summary; older pages load as the end nears, and long lists render only the rows
 * near the viewport.
 */
export function ActivityPage({ summary }: { summary: WorkspaceSummary["summary"] }) {
  const header = (
    <PageHeader
      title="操作紀錄"
      info="內容與成員的建立、修改與發布，保留 60 天。"
      breadcrumbs={crumbsFor("activity")}
    />
  );
  if (!summary?.canManage)
    return (
      <>
        {header}
        <EmptyState title="需要網站管理權限" info="請以網站管理員帳號登入後再查看。" />
      </>
    );
  return (
    <>
      {header}
      <ActivityLog summary={summary} />
    </>
  );
}

function ActivityLog({ summary }: { summary: Summary }) {
  const [list, setList] = useState<{ items: ActivityEvent[]; next: string | null }>({
    items: summary.history,
    next: summary.historyCursor,
  });
  const more = useNextPage();
  // A newer first page (revisit, refresh) replaces the list unless the reader loaded further.
  useLoaderSeed(
    summary,
    list.items.length <= summary.history.length && more.status !== "loading",
    (source) => {
      more.reset();
      setList({ items: source.history, next: source.historyCursor });
    },
  );

  const loadMore = (retry = false) => {
    const before = list.next;
    if (!before) return;
    void more.load(
      before,
      () => listActivity({ data: { before } }),
      (page) => {
        if (page.state !== "ok") return false;
        setList((current) => ({
          items: [...current.items, ...page.items],
          next: page.nextCursor,
        }));
        return true;
      },
      { retry },
    );
  };

  if (!list.items.length) return <EmptyState icon={<History />} title="尚無操作紀錄" />;
  return (
    <>
      <VirtualList
        items={list.items}
        getKey={(event) => event.id}
        estimateSize={64}
        label={`操作紀錄，已載入 ${list.items.length} 筆`}
        complete={!list.next}
        className={sectionSurface}
        itemClassName="min-w-0"
        renderItem={(event) => <ActivityRow event={event} />}
      />
      <AutoLoadRow
        className="mt-3"
        hasMore={Boolean(list.next)}
        status={more.status}
        count={list.items.length}
        onLoad={() => loadMore()}
        onRetry={() => loadMore(true)}
        errorText="無法載入較早的紀錄，請再試一次。"
      />
    </>
  );
}
