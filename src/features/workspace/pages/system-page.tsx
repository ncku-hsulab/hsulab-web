import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { EmptyState, Page, PageHeader } from "@/features/workspace/components/page-layout";
import { DrillList } from "@/features/workspace/components/drill-list";
import { navItem } from "@/features/workspace/lib/nav";
import { hasLevel } from "@/features/auth/lib/website-level";
import { actionLabels } from "@/features/workspace/lib/audit-labels";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { BookingPolicySettings } from "@/features/booking/components/booking-policy-settings";

/** Members, the activity log and search/share settings, one level down each (administrators). */
export function SystemPage({ summary }: { summary: WorkspaceSummary["summary"] }) {
  if (!summary || !hasLevel(summary.level, "admin"))
    return (
      <Page width="narrow">
        <EmptyState title="需要網站管理員權限" description="請以網站管理員帳號登入後再查看。" />
      </Page>
    );
  const latest = summary.history[0];
  return (
    <Page width="narrow">
      <PageHeader title="系統" description="成員、操作紀錄與搜尋分享設定。" />
      <DrillList
        label="系統管理"
        rows={
          summary.canManage
            ? [
                { item: navItem("members"), summary: `${summary.members} 位成員` },
                {
                  item: navItem("activity"),
                  summary: latest
                    ? `最近：${actionLabels[latest.action] ?? latest.action}${latest.target ? `「${latest.target}」` : ""} · ${formatTaipei(latest.createdAt, "short")}`
                    : "尚無操作紀錄",
                },
                { item: navItem("seo"), summary: "首頁標題、描述、關鍵字與分享圖片" },
              ]
            : []
        }
      />
      {summary.level === "admin" && (
        <div className="mt-8">
          <BookingPolicySettings />
        </div>
      )}
    </Page>
  );
}
