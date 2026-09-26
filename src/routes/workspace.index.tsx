import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CircleUserRound,
  FileText,
  FlaskConical,
  Lock,
  Megaphone,
  Newspaper,
  PenLine,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Page } from "../workspace/shell/page";
import { actionLabels, kindLabels } from "../workspace/audit-labels";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/")({
  head: () => ({ meta: [{ title: "總覽 — HsuLab 網站管理" }] }),
  component: WorkspaceHome,
});

const taipei = { timeZone: "Asia/Taipei" } as const;

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { ...taipei, hour: "numeric", hour12: false }).format(
      new Date(),
    ),
  );
  return hour < 5
    ? "夜深了"
    : hour < 11
      ? "早安"
      : hour < 14
        ? "午安"
        : hour < 18
          ? "午後好"
          : "晚安";
}

function WorkspaceHome() {
  const { identity, summary } = layout.useLoaderData();
  const name = identity?.state === "authenticated" ? identity.member?.displayName : undefined;

  if (!summary)
    return (
      <Page width="narrow">
        <EmptyState
          icon={<Lock />}
          title={identity?.state === "authenticated" ? "帳號尚未關聯成員檔案" : "暫時無法驗證登入"}
          description={
            identity?.state === "authenticated"
              ? "請聯絡網站管理員建立或綁定你的成員檔案。"
              : "登入狀態可能已過期，請重新登入。"
          }
          action={
            <Button asChild>
              <a href="/auth/login?returnTo=%2Fworkspace">重新登入</a>
            </Button>
          }
        />
      </Page>
    );

  const today = new Date().toLocaleDateString("zh-TW", {
    ...taipei,
    month: "long",
    day: "numeric",
    weekday: "long",
  });

  return (
    <Page>
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{today}</p>
          <h1 className="mt-1 text-[26px] font-semibold tracking-tight lg:text-[30px]">
            {greeting()}
            {name ? `，${name}` : ""}
          </h1>
        </div>
        {summary.canManage && (
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <a href="/workspace/content?kind=news">
                <Megaphone />
                發布消息
              </a>
            </Button>
            <Button asChild>
              <a href="/workspace/content?kind=blog">
                <PenLine />
                撰寫文章
              </a>
            </Button>
          </div>
        )}
      </header>

      <div className="mb-8 grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card shadow-soft sm:grid-cols-4">
        <Stat
          label="待回覆預約"
          value={summary.pending}
          href="/workspace/calendar"
          highlight={summary.pending > 0}
        />
        <Stat label="接下來的行程" value={summary.events.length} href="/workspace/calendar" />
        {summary.canManage ? (
          <>
            <Stat label="內容草稿" value={summary.drafts} href="/workspace/content?kind=blog" />
            <Stat label="成員檔案" value={summary.members} href="/workspace/members" />
          </>
        ) : (
          <>
            <Stat label="內部資料" value={summary.pages.length} />
            <Stat label="我的公開頁" value="編輯" href="/workspace/profile" />
          </>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid content-start gap-8">
          <section aria-labelledby="home-personal">
            <h2 id="home-personal" className="mb-3 text-sm font-semibold text-muted-foreground">
              我的工作
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Destination
                href="/workspace/calendar"
                icon={CalendarDays}
                title="行事曆與預約"
                detail={
                  summary.pending ? `${summary.pending} 筆預約等待回覆` : "安排時間、預約其他成員"
                }
                attention={summary.pending > 0}
              />
              <Destination
                href="/workspace/profile"
                icon={CircleUserRound}
                title="我的公開頁"
                detail="個人介紹、聯絡方式與研究成果"
              />
            </div>
          </section>

          {summary.canManage && (
            <section aria-labelledby="home-publishing">
              <h2 id="home-publishing" className="mb-3 text-sm font-semibold text-muted-foreground">
                網站出版
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Destination
                  href="/workspace/content?kind=blog"
                  icon={Newspaper}
                  title="部落格"
                  detail="撰寫文章與研究紀錄"
                />
                <Destination
                  href="/workspace/content?kind=news"
                  icon={Megaphone}
                  title="最新消息"
                  detail="實驗室公告與近期動態"
                />
                <Destination
                  href="/workspace/content?kind=page"
                  icon={FileText}
                  title="自訂頁面"
                  detail="規則、介紹與常設內容"
                />
                <Destination
                  href="/workspace/publications"
                  icon={FlaskConical}
                  title="研究與成果"
                  detail="論文、研究進度與專案"
                />
              </div>
            </section>
          )}

          {summary.canManage && summary.history.length > 0 && (
            <section aria-labelledby="home-activity">
              <div className="mb-3 flex items-center justify-between">
                <h2 id="home-activity" className="text-sm font-semibold text-muted-foreground">
                  近期操作
                </h2>
                <a
                  href="/workspace/system"
                  className="text-[13px] text-muted-foreground hover:text-foreground"
                >
                  全部紀錄
                </a>
              </div>
              <ol className="divide-y divide-border rounded-xl border border-border bg-card">
                {summary.history.slice(0, 5).map((event) => (
                  <li key={event.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <span className="size-1.5 shrink-0 rounded-full bg-primary/60" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">
                      {actionLabels[event.action] ?? event.action}
                      <span className="text-muted-foreground">
                        {" · "}
                        {kindLabels[event.kind] ?? event.kind}
                      </span>
                    </span>
                    <time
                      dateTime={event.createdAt}
                      className="shrink-0 text-xs text-muted-foreground tabular-nums"
                    >
                      {new Date(event.createdAt).toLocaleString("zh-TW", {
                        ...taipei,
                        month: "numeric",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <aside className="grid content-start gap-8">
          <section aria-labelledby="home-upcoming">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="home-upcoming" className="text-sm font-semibold text-muted-foreground">
                接下來的安排
              </h2>
              <a
                href="/workspace/calendar"
                className="text-[13px] text-muted-foreground hover:text-foreground"
              >
                開啟行事曆
              </a>
            </div>
            {summary.events.length ? (
              <ol className="grid gap-2">
                {summary.events.map((event) => {
                  const start = new Date(event.startsAt);
                  return (
                    <li key={event.id}>
                      <a
                        href="/workspace/calendar"
                        aria-label={`${event.title || "已確認預約"}，${start.toLocaleString("zh-TW", { ...taipei, dateStyle: "medium", timeStyle: "short" })}`}
                        className="flex items-center gap-3.5 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/25 hover:bg-accent/40"
                      >
                        <span className="grid w-12 shrink-0 place-items-center rounded-lg bg-muted py-1.5 leading-none">
                          <span className="text-[11px] text-muted-foreground">
                            {start.toLocaleDateString("zh-TW", { ...taipei, month: "short" })}
                          </span>
                          <span className="mt-1 text-lg font-semibold tabular-nums">
                            {start
                              .toLocaleDateString("zh-TW", { ...taipei, day: "numeric" })
                              .replace("日", "")}
                          </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {event.title || "已確認預約"}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {start.toLocaleString("zh-TW", {
                              ...taipei,
                              weekday: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                目前沒有已確認的行程。
              </p>
            )}
          </section>

          {summary.pages.length > 0 && (
            <section aria-labelledby="home-internal">
              <h2 id="home-internal" className="mb-3 text-sm font-semibold text-muted-foreground">
                內部資料
              </h2>
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {summary.pages.map((page) => (
                  <li key={page.slug}>
                    <a
                      href={`/pages/${page.slug}`}
                      className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-accent/40"
                    >
                      <span className="truncate">{page.navigationLabel || page.title}</span>
                      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </Page>
  );
}

function Stat({
  label,
  value,
  href,
  highlight,
}: {
  label: string;
  value: number | string;
  href?: string;
  highlight?: boolean;
}) {
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {highlight && <span className="size-1.5 rounded-full bg-primary" aria-hidden />}
        {label}
      </p>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
    </>
  );
  const cell =
    "border-border p-4 sm:p-5 [&:nth-child(odd)]:border-r sm:[&:not(:last-child)]:border-r [&:nth-child(-n+2)]:border-b sm:[&:nth-child(-n+2)]:border-b-0";
  return href ? (
    <a href={href} className={`${cell} block transition-colors hover:bg-accent/40`}>
      {body}
    </a>
  ) : (
    <div className={cell}>{body}</div>
  );
}

function Destination({
  href,
  icon: Icon,
  title,
  detail,
  attention,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  detail: string;
  attention?: boolean;
}) {
  return (
    <a
      href={href}
      className="group flex items-start gap-3.5 rounded-xl border border-border bg-card p-4 shadow-soft transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-primary/25 hover:shadow-float motion-reduce:hover:translate-y-0"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-medium">
          {title}
          {attention && <span className="size-1.5 rounded-full bg-primary" aria-hidden />}
        </span>
        <span className="mt-0.5 block text-[13px] text-muted-foreground">{detail}</span>
      </span>
      <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </a>
  );
}
