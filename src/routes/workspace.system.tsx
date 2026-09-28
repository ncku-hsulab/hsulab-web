import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { Activity, ChartColumn, FileText, History, Users } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { ActivityList } from "@/features/workspace/dashboard/activity-list";
import { getPageViews } from "@/features/site/page-views.functions";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { EmptyState, Page, PageHeader } from "@/features/workspace/shell/page";
import { Button } from "@/shared/ui/button";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/system")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/system", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "系統總覽 — HsuLab 網站管理" }] }),
  loader: () => getPageViews(),
  component: System,
});

const sectionNames: Record<string, string> = {
  "/": "首頁",
  research: "研究方向",
  publications: "出版品與成果",
  news: "最新消息",
  blogs: "部落格",
  members: "成員",
  pages: "自訂頁面",
  search: "搜尋",
};

function System() {
  const { summary } = layout.useLoaderData();
  const views = Route.useLoaderData();
  if (!summary?.canManage)
    return (
      <Page width="narrow">
        <EmptyState title="需要網站管理權限" description="請以網站管理員帳號登入後再查看。" />
      </Page>
    );
  const totalViews = views.sections.reduce((sum, view) => sum + view.views, 0);
  const maxViews = Math.max(1, ...views.sections.map((view) => view.views));
  const trend = lastDays(views.daily, 30);
  const recent = trend.slice(-7).reduce((sum, day) => sum + day.views, 0);
  return (
    <Page>
      <PageHeader
        eyebrow="系統"
        title="系統總覽"
        description="網站資料規模、近 30 天瀏覽與最近的管理操作。"
        className="max-lg:mb-0"
        actions={
          <Button variant="outline" className="rounded-full max-lg:hidden" asChild>
            <a href="/workspace/members">
              <Users />
              管理成員
            </a>
          </Button>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric
          icon={<Users />}
          label="成員檔案"
          value={summary.members}
          href="/workspace/members"
        />
        <Metric
          icon={<FileText />}
          label="內容草稿"
          value={summary.drafts}
          href="/workspace/content?kind=blog"
        />
        <Metric icon={<Activity />} label="近 30 天瀏覽" value={totalViews} />
        <Metric icon={<ChartColumn />} label="近 7 天瀏覽" value={recent} />
      </div>

      <section
        aria-labelledby="system-trend"
        className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-soft"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="system-trend" className="text-[15px] font-semibold">
            每日瀏覽
          </h2>
          <p className="text-xs text-muted-foreground">
            近 30 天 · 不記錄訪客身分，也不代表不重複訪客人數
          </p>
        </div>
        <TrendChart days={trend} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section
          aria-labelledby="system-sections"
          className="rounded-2xl border border-border bg-card p-5 shadow-soft"
        >
          <h2 id="system-sections" className="text-[15px] font-semibold">
            熱門區塊
          </h2>
          <p className="mt-0.5 mb-4 text-xs text-muted-foreground">
            依頁面類別彙整的近 30 天瀏覽。
          </p>
          {views.sections.length ? (
            <ul className="grid gap-3.5">
              {views.sections.map((view, index) => (
                <li key={view.section} className="grid gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="w-4 text-xs text-muted-foreground tabular-nums">
                        {index + 1}
                      </span>
                      <span className="truncate">{sectionNames[view.section] ?? view.section}</span>
                    </span>
                    <span className="font-medium tabular-nums">
                      {view.views.toLocaleString("zh-TW")}
                    </span>
                  </div>
                  <div className="ml-6 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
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
          ) : (
            <EmptyState
              icon={<ChartColumn />}
              title="尚無瀏覽紀錄"
              className="border-0 bg-transparent py-6"
            />
          )}
        </section>
        <section
          aria-labelledby="system-activity"
          className="rounded-2xl border border-border bg-card p-5 shadow-soft"
        >
          <h2 id="system-activity" className="text-[15px] font-semibold">
            近期操作
          </h2>
          <p className="mt-0.5 mb-2 text-xs text-muted-foreground">
            最近 20 筆內容與成員管理紀錄。
          </p>
          {summary.history.length ? (
            <ActivityList events={summary.history} />
          ) : (
            <EmptyState
              icon={<History />}
              title="尚無操作紀錄"
              className="border-0 bg-transparent py-6"
            />
          )}
        </section>
      </div>
    </Page>
  );
}

/** Fills missing days with zero so the chart keeps a steady time axis. */
function lastDays(daily: { day: string; views: number }[], count: number) {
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

function TrendChart({ days }: { days: { day: string; views: number }[] }) {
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

function Metric({
  icon,
  label,
  value,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  href?: string;
}) {
  const body = (
    <>
      <span className="grid size-9 place-items-center rounded-full bg-accent text-accent-foreground [&_svg]:size-4">
        {icon}
      </span>
      <span className="mt-3 block text-2xl leading-none font-semibold tracking-tight tabular-nums sm:mt-4 sm:text-[28px]">
        {value.toLocaleString("zh-TW")}
      </span>
      <span className="mt-1.5 block text-xs text-muted-foreground">{label}</span>
    </>
  );
  const card = "group block rounded-2xl border border-border bg-card p-3.5 shadow-soft sm:p-5";
  return href ? (
    <a
      href={href}
      className={cn(
        card,
        "transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-float",
      )}
    >
      {body}
    </a>
  ) : (
    <div className={card}>{body}</div>
  );
}
