import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { ChartColumn } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPageViews } from "@/features/site/server/page-views.functions";
import { EmptyState, Page, PageHeader } from "@/features/workspace/components/page-layout";
import { DrillList } from "@/features/workspace/components/drill-list";
import { navItem } from "@/features/workspace/lib/nav";
import { actionLabels } from "@/features/workspace/lib/audit-labels";
import { formatTaipei } from "@/features/workspace/lib/format-date";

export const sectionNames: Record<string, string> = {
  "/": "首頁",
  research: "研究方向",
  publications: "出版品與成果",
  news: "最新消息",
  blogs: "部落格",
  members: "成員",
  pages: "自訂頁面",
  search: "搜尋",
};

/** Members and the activity log one level down, then 30-day traffic in one card. */
export function SystemPage({
  summary,
  views,
}: {
  summary: WorkspaceSummary["summary"];
  views: Awaited<ReturnType<typeof getPageViews>>;
}) {
  if (!summary?.canManage)
    return (
      <Page width="narrow">
        <EmptyState title="需要網站管理權限" description="請以網站管理員帳號登入後再查看。" />
      </Page>
    );
  const totalViews = views.sections.reduce((sum, view) => sum + view.views, 0);
  const topSections = views.sections.slice(0, 5);
  const maxViews = Math.max(1, ...topSections.map((view) => view.views));
  const trend = lastDays(views.daily, 30);
  const latest = summary.history[0];
  return (
    <Page width="narrow">
      <PageHeader title="系統" description="成員、操作紀錄與網站瀏覽。" />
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
        ]}
      />

      <section
        aria-labelledby="system-traffic"
        className="mt-7 rounded-2xl border border-border bg-card p-5 shadow-soft"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="system-traffic" className="text-[15px] font-semibold">
            網站瀏覽
          </h2>
          <p className="text-sm tabular-nums">
            <span className="text-2xl font-semibold">{totalViews.toLocaleString("zh-TW")}</span>
            <span className="ml-1.5 text-muted-foreground">次 · 近 30 天</span>
          </p>
        </div>
        <TrendChart days={trend} />
        {topSections.length ? (
          <>
            <h3 className="mt-6 mb-3 text-[13px] font-medium text-muted-foreground">熱門區塊</h3>
            <ul className="grid gap-3">
              {topSections.map((view, index) => (
                <li key={view.section} className="grid gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate">{sectionNames[view.section] ?? view.section}</span>
                    <span className="font-medium tabular-nums">
                      {view.views.toLocaleString("zh-TW")}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div
                      className="h-full origin-left rounded-full bg-primary/75 motion-safe:animate-[grow_0.7s_cubic-bezier(0.22,1,0.36,1)_both]"
                      style={{
                        width: `${(view.views / maxViews) * 100}%`,
                        animationDelay: `${index * 50}ms`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <EmptyState
            icon={<ChartColumn />}
            title="尚無瀏覽紀錄"
            className="border-0 bg-transparent py-6"
          />
        )}
        <p className="mt-5 text-xs text-muted-foreground">
          不記錄訪客身分，數字也不代表不重複訪客人數。
        </p>
      </section>
    </Page>
  );
}

/** Fills missing days with zero so the chart keeps a steady time axis. */
export function lastDays(daily: { day: string; views: number }[], count: number) {
  const byDay = new Map(daily.map((entry) => [entry.day, entry.views]));
  const today = new Date();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() - (count - 1 - index),
      ),
    );
    const day = date.toISOString().slice(0, 10);
    return { day, views: byDay.get(day) ?? 0 };
  });
}

export function TrendChart({ days }: { days: { day: string; views: number }[] }) {
  const max = Math.max(1, ...days.map((day) => day.views));
  const peak = days.reduce((best, day) => (day.views > best.views ? day : best), days[0]);
  return (
    <figure className="mt-5" aria-label="近 30 天每日瀏覽長條圖">
      <div className="flex h-36 items-end gap-[3px] sm:gap-1.5" aria-hidden>
        {days.map((day, index) => {
          const height = day.views ? Math.max(6, (day.views / max) * 100) : 2;
          return (
            <div key={day.day} className="group relative flex h-full flex-1 items-end">
              <div
                className={cn(
                  "w-full origin-bottom rounded-t-[4px] transition-colors motion-safe:animate-[rise_0.6s_cubic-bezier(0.22,1,0.36,1)_both]",
                  day.views ? "bg-primary/70 group-hover:bg-primary" : "bg-muted",
                )}
                style={{ height: `${height}%`, animationDelay: `${index * 15}ms` }}
              />
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 -translate-x-1/2 rounded-md bg-foreground px-2 py-1 text-[11px] whitespace-nowrap text-background opacity-0 shadow-float transition-opacity group-hover:opacity-100">
                {day.day.slice(5).replace("-", "/")} · {day.views}
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="mt-2 flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>{days[0]?.day.slice(5).replace("-", "/")}</span>
        {peak && peak.views > 0 && (
          <span>
            高峰 {peak.day.slice(5).replace("-", "/")} · {peak.views} 次
          </span>
        )}
        <span>今天</span>
      </figcaption>
    </figure>
  );
}
