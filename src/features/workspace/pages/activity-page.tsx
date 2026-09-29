import { History } from "lucide-react";
import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { ActivityList } from "@/features/workspace/components/activity-list";
import { EmptyState, Page, PageHeader } from "@/features/workspace/components/page-layout";

/** The latest content and member changes, newest first. */
export function ActivityPage({ summary }: { summary: WorkspaceSummary["summary"] }) {
  if (!summary?.canManage)
    return (
      <Page width="narrow">
        <EmptyState title="需要網站管理權限" description="請以網站管理員帳號登入後再查看。" />
      </Page>
    );
  return (
    <Page width="narrow">
      <PageHeader title="操作紀錄" description="最近 20 筆內容與成員的建立、修改與發布。" />
      {summary.history.length ? (
        <div className="rounded-2xl border border-border bg-card px-4 py-2 shadow-soft">
          <ActivityList events={summary.history} />
        </div>
      ) : (
        <EmptyState icon={<History />} title="尚無操作紀錄" />
      )}
    </Page>
  );
}
