import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { Activity, ArrowRight, ChartColumn, FileText, History, Users } from "lucide-react";
import { getPageViews } from "../page-views.functions";
import { requireWorkspaceAccess } from "../workspace-access";
import { actionLabels, kindLabels } from "../workspace/audit-labels";
import { EmptyState, Page, PageHeader, SectionCard } from "../workspace/shell/page";
import { Button } from "@/components/ui/button";
import { formatTaipei } from "../workspace/format-date";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/system")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/system", "admin"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "系統總覽 — HsuLab 網站管理" }] }),
  loader: () => getPageViews(),
  component: System,
});

function System() {
  const { summary } = layout.useLoaderData();
  const views = Route.useLoaderData();
  if (!summary?.canManage)
    return (
      <Page width="narrow">
        <EmptyState title="需要網站管理權限" description="請以網站管理員帳號登入後再查看。" />
      </Page>
    );
  const totalViews = views.reduce((sum, view) => sum + (view._sum.views ?? 0), 0);
  const maxViews = Math.max(1, ...views.map((view) => view._sum.views ?? 0));
  return (
    <Page>
      <PageHeader
        eyebrow="系統"
        title="系統總覽"
        description="網站資料規模、近 30 天瀏覽與最近的管理操作。"
        actions={
          <Button variant="outline" asChild>
            <a href="/workspace/members">
              <Users />
              管理成員
            </a>
          </Button>
        }
      />
      <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Metric icon={<Users />} label="成員檔案" value={summary.members} />
        <Metric icon={<FileText />} label="內容草稿" value={summary.drafts} />
        <Metric icon={<Activity />} label="近 30 天瀏覽" value={totalViews} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="近 30 天瀏覽紀錄"
          description="依頁面類別彙整；不記錄訪客身分，也不代表不重複訪客人數。"
        >
          {views.length ? (
            <ul className="grid gap-3">
              {views.map((view) => {
                const count = view._sum.views ?? 0;
                return (
                  <li key={view.section} className="grid gap-1.5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span>{view.section}</span>
                      <span className="font-medium tabular-nums">
                        {count.toLocaleString("zh-TW")}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div
                        className="h-full rounded-full bg-primary/70"
                        style={{ width: `${(count / maxViews) * 100}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={<ChartColumn />}
              title="尚無瀏覽紀錄"
              className="border-0 bg-transparent py-6"
            />
          )}
        </SectionCard>
        <SectionCard
          title="近期操作"
          description="最近 20 筆內容與成員管理紀錄。"
          bodyClassName="p-0"
        >
          {summary.history.length ? (
            <ol className="divide-y divide-border">
              {summary.history.map((event) => (
                <li key={event.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                    {kindLabels[event.kind] ?? event.kind}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {actionLabels[event.action] ?? event.action}
                  </span>
                  <time
                    dateTime={event.createdAt}
                    className="shrink-0 text-xs text-muted-foreground tabular-nums"
                  >
                    {formatTaipei(event.createdAt)}
                  </time>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState
              icon={<History />}
              title="尚無操作紀錄"
              className="m-5 border-0 bg-transparent py-6"
            />
          )}
        </SectionCard>
      </div>
      <a
        href="/workspace/members"
        className="group mt-6 flex items-center justify-between rounded-xl border border-border bg-card px-5 py-4 shadow-soft transition-colors hover:border-primary/25"
      >
        <span>
          <span className="block font-medium">成員與帳號關聯</span>
          <span className="text-[13px] text-muted-foreground">
            建立成員檔案、設定公開名錄、綁定單一入口帳號
          </span>
        </span>
        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </a>
    </Page>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-soft">
      <span className="grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-[18px]">
        {icon}
      </span>
      <span>
        <span className="block text-xs text-muted-foreground">{label}</span>
        <span className="block text-2xl font-semibold tracking-tight tabular-nums">
          {value.toLocaleString("zh-TW")}
        </span>
      </span>
    </div>
  );
}
