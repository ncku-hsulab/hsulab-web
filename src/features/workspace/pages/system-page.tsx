import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { EmptyState, Page, PageHeader } from "@/features/workspace/components/page-layout";
import { DrillList } from "@/features/workspace/components/drill-list";
import { navItem } from "@/features/workspace/lib/nav";
import { hasLevel } from "@/features/auth/lib/website-level";
import { actionLabels } from "@/features/workspace/lib/audit-labels";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { BookingPolicySettings } from "@/features/booking/components/booking-policy-settings";

/** Members, the activity log and site analytics, one level down each; editors see analytics. */
export function SystemPage({ summary }: { summary: WorkspaceSummary["summary"] }) {
  if (!summary || !hasLevel(summary.level, "editor"))
    return (
      <Page width="narrow">
        <EmptyState title="需要編輯權限" description="請以編輯或網站管理員帳號登入後再查看。" />
      </Page>
    );
  const latest = summary.history[0];
  const analytics = { item: navItem("analytics"), summary: "流量（Umami）與 Google 搜尋表現" };
  return (
    <Page width="narrow">
      <PageHeader
        title="系統"
        description={summary.canManage ? "成員、操作紀錄、網站分析與搜尋分享設定。" : "網站分析。"}
      />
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
                analytics,
                { item: navItem("seo"), summary: "首頁標題、描述、關鍵字與分享圖片" },
              ]
            : [analytics]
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
