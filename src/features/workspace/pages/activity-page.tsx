import { History } from "lucide-react";
import { Section } from "@ncku-hsulab/ui/list";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { ActivityList } from "@/features/workspace/components/activity-list";
import { crumbsFor } from "@/features/workspace/lib/nav";

/** The latest content and member changes, newest first. */
export function ActivityPage({ summary }: { summary: WorkspaceSummary["summary"] }) {
  const header = (
    <PageHeader
      title="操作紀錄"
      info="最近 20 筆內容與成員的建立、修改與發布。"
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
      {summary.history.length ? (
        <Section label="操作紀錄">
          <ActivityList events={summary.history} />
        </Section>
      ) : (
        <EmptyState icon={<History />} title="尚無操作紀錄" />
      )}
    </>
  );
}
