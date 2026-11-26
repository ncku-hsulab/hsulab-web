import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { EmptyState, Page, PageHeader } from "@/features/workspace/components/page-layout";
import { DrillList } from "@/features/workspace/components/drill-list";
import { navItem } from "@/features/workspace/lib/nav";
import { actionLabels } from "@/features/workspace/lib/audit-labels";
import { formatTaipei } from "@/features/workspace/lib/format-date";

/** Members, the activity log and site analytics, one level down each. */
export function SystemPage({ summary }: { summary: WorkspaceSummary["summary"] }) {
  if (!summary?.canManage)
    return (
      <Page width="narrow">
        <EmptyState title="需要網站管理權限" description="請以網站管理員帳號登入後再查看。" />
      </Page>
    );
  const latest = summary.history[0];
  return (
    <Page width="narrow">
      <PageHeader title="系統" description="成員、操作紀錄與網站分析。" />
      <DrillList
        label="系統管理"
        rows={[
          { item: navItem("members"), summary: `${summary.members} 位成員` },
          {
            item: navItem("activity"),
            summary: latest
              ? `最近：${actionLabels[latest.action] ?? latest.action}${latest.target ? `「${latest.target}」` : ""} · ${formatTaipei(latest.createdAt, "short")}`
              : "尚無操作紀錄",
          },
          { item: navItem("analytics"), summary: "流量（Umami）與 Google 搜尋表現" },
        ]}
      />
    </Page>
  );
}
