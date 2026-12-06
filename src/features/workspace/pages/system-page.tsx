import { History, Search, Users } from "lucide-react";
import { NavigationRow, Section } from "@ncku-hsulab/ui/list";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { navItem } from "@/features/workspace/lib/nav";
import { hasLevel } from "@/features/auth/lib/website-level";
import { actionLabels } from "@/features/workspace/lib/audit-labels";
import { formatTaipei } from "@/features/workspace/lib/format-date";
import { BookingPolicySettings } from "@/features/booking/components/booking-policy-settings";

/** Members, the activity log and search/share settings, one level down each (administrators). */
export function SystemPage({ summary }: { summary: WorkspaceSummary["summary"] }) {
  if (!summary || !hasLevel(summary.level, "admin"))
    return (
      <>
        <PageHeader title="系統" />
        <EmptyState title="需要網站管理員權限" info="請以網站管理員帳號登入後再查看。" />
      </>
    );
  const latest = summary.history[0];
  return (
    <>
      <PageHeader
        title="系統"
        phoneTitle="large"
        info="成員、操作紀錄、搜尋與分享設定，以及預約規則。"
      />
      {summary.canManage && (
        <Section label="系統管理">
          <NavigationRow
            icon={Users}
            title={navItem("members").label}
            value={`${summary.members} 位`}
            href={navItem("members").href}
            tour="drill-members"
          />
          <NavigationRow
            icon={History}
            title={navItem("activity").label}
            subtitle={
              latest
                ? `${actionLabels[latest.action] ?? latest.action}${latest.target ? `「${latest.target}」` : ""} · ${formatTaipei(latest.createdAt, "short")}`
                : undefined
            }
            href={navItem("activity").href}
            tour="drill-activity"
          />
          <NavigationRow
            icon={Search}
            title={navItem("seo").label}
            href={navItem("seo").href}
            tour="drill-seo"
          />
        </Section>
      )}
      {summary.level === "admin" && <BookingPolicySettings />}
    </>
  );
}
