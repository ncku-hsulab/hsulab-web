import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { Link, useRouter } from "@tanstack/react-router";
import { DraftDeletion } from "@/features/content/components/draft-deletion";
import { workspaceLinkProps } from "@/features/workspace/lib/nav";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CircleUserRound,
  FilePen,
  FileText,
  FlaskConical,
  Inbox,
  Lock,
  Megaphone,
  Newspaper,
  PenLine,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { hasLevel } from "@/features/auth/lib/website-level";
import { Button } from "@/components/ui/button";
import { EmptyState, Page } from "@/features/workspace/components/page-layout";
import { ActivityList } from "@/features/workspace/components/activity-list";
import { formatTaipei, taipeiParts } from "@/features/workspace/lib/format-date";

export function greeting(hour: number) {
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

/** The workspace landing page: greeting, counts, shortcuts, activity and agenda. */
export function DashboardPage({
  identity,
  summary,
}: Pick<WorkspaceSummary, "identity" | "summary">) {
  const name = identity?.state === "authenticated" ? identity.member?.displayName : undefined;
  const router = useRouter();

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

  const now = new Date();
  const today = formatTaipei(now, "monthDay");
  const next = summary.events[0];
  const editor = hasLevel(summary.level, "editor");
  const brief = [
    summary.pending ? `${summary.pending} 筆預約等你回覆` : "沒有待回覆的預約",
    summary.events.length ? `接下來有 ${summary.events.length} 個行程` : "近期沒有排定行程",
    ...(summary.drafts ? [`${summary.drafts} 篇草稿尚未發布`] : []),
  ];

  const shortcuts: { href: string; icon: LucideIcon; label: string; attention?: boolean }[] = [
    {
      href: "/workspace/calendar",
      icon: CalendarDays,
      label: "行事曆",
      attention: summary.pending > 0,
    },
    { href: "/workspace/profile", icon: CircleUserRound, label: "我的公開頁" },
    { href: "/workspace/content?kind=blog", icon: Newspaper, label: "部落格" },
    ...(editor
      ? [
          { href: "/workspace/content?kind=news", icon: Megaphone, label: "最新消息" },
          { href: "/workspace/content?kind=page", icon: FileText, label: "自訂頁面" },
        ]
      : []),
    { href: "/workspace/publications", icon: FlaskConical, label: "研究與成果" },
  ];

  return (
    <Page className="max-lg:pt-4">
      <section
        aria-labelledby="home-greeting"
        className="relative mb-6 overflow-hidden rounded-[28px] bg-primary px-5 py-6 text-primary-foreground sm:px-8 sm:py-8"
      >
        {/* Quiet texture: a lab-notebook grid that fades out to the right. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(100deg,transparent_30%,#000)]"
        />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[13px] text-primary-foreground/70">
              <span className="size-1.5 rounded-full bg-marker" aria-hidden />
              {today}
            </p>
            <h1
              id="home-greeting"
              className="mt-2 text-[28px] leading-tight font-semibold tracking-tight text-balance sm:text-[34px]"
            >
              {greeting(taipeiParts(now).hour)}
              {name ? `，${name}` : ""}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-pretty text-primary-foreground/75">
              {brief.join("，")}。
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                to="/workspace/content"
                search={{ kind: "blog" }}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-marker px-4 text-sm font-semibold text-foreground transition-transform hover:-translate-y-px active:scale-[0.98]"
              >
                <PenLine className="size-4" />
                撰寫文章
              </Link>
              {editor && (
                <Link
                  to="/workspace/content"
                  search={{ kind: "news" }}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-primary-foreground/25 px-4 text-sm font-medium transition-colors hover:bg-primary-foreground/10"
                >
                  <Megaphone className="size-4" />
                  發布消息
                </Link>
              )}
            </div>
          </div>
          <Link
            to="/workspace/calendar"
            className="group flex min-w-0 items-center gap-3.5 rounded-2xl bg-primary-foreground/10 p-3.5 ring-1 ring-primary-foreground/15 backdrop-blur-sm transition-colors hover:bg-primary-foreground/15 lg:w-72"
          >
            {next ? (
              <>
                <span className="grid w-12 shrink-0 place-items-center rounded-xl bg-primary-foreground py-1.5 leading-none text-primary">
                  <span className="text-[11px] opacity-70">
                    {taipeiParts(next.startsAt).month}月
                  </span>
                  <span className="mt-1 text-lg font-semibold tabular-nums">
                    {taipeiParts(next.startsAt).day}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] text-primary-foreground/60">下一個行程</span>
                  <span className="block truncate text-sm font-medium">
                    {next.title || "已確認預約"}
                  </span>
                  <span className="block text-xs text-primary-foreground/70 tabular-nums">
                    {formatTaipei(next.startsAt, "weekdayTime")}
                  </span>
                </span>
              </>
            ) : (
              <>
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary-foreground/15">
                  <CalendarDays className="size-5" />
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium">行程是空的</span>
                  <span className="block text-xs text-primary-foreground/70">
                    開啟行事曆安排時間
                  </span>
                </span>
              </>
            )}
            <ArrowRight className="size-4 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </section>

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          icon={Inbox}
          label="待回覆預約"
          value={summary.pending}
          href="/workspace/calendar"
          highlight={summary.pending > 0}
        />
        <Stat
          icon={CalendarDays}
          label="接下來的行程"
          value={summary.events.length}
          href="/workspace/calendar"
        />
        {editor ? (
          <>
            <Stat
              icon={FilePen}
              label="內容草稿"
              value={summary.drafts}
              href="/workspace/content?kind=blog"
            />
            {summary.canManage ? (
              <Stat
                icon={Users}
                label="成員檔案"
                value={summary.members}
                href="/workspace/members"
              />
            ) : (
              <Stat icon={FileText} label="內部資料" value={summary.pages.length} />
            )}
          </>
        ) : (
          <>
            <Stat icon={FileText} label="內部資料" value={summary.pages.length} />
            <Stat
              icon={CircleUserRound}
              label="我的公開頁"
              value="編輯"
              href="/workspace/profile"
            />
          </>
        )}
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 content-start gap-8">
          <section aria-labelledby="home-shortcuts">
            <h2 id="home-shortcuts" className="mb-3 text-sm font-semibold">
              捷徑
            </h2>
            <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-6 xl:grid-cols-3">
              {shortcuts.map((item) => (
                <li key={item.href}>
                  <Shortcut {...item} />
                </li>
              ))}
            </ul>
          </section>

          {summary.recentDrafts.length > 0 && (
            <section aria-labelledby="home-drafts">
              <h2 id="home-drafts" className="mb-3 text-sm font-semibold">
                最近草稿
              </h2>
              <ul className="grid gap-3">
                {summary.recentDrafts.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3"
                  >
                    <Link
                      to="/workspace/content"
                      search={{ kind: entry.kind, id: entry.id }}
                      className="min-w-0 flex-1 truncate text-sm font-medium"
                    >
                      {entry.title}
                    </Link>
                    <DraftDeletion
                      label={entry.title}
                      kind={entry.kind}
                      id={entry.id}
                      onComplete={async () => {
                        await router.invalidate();
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {summary.canManage && summary.history.length > 0 && (
            <section aria-labelledby="home-activity">
              <div className="mb-2 flex items-center justify-between">
                <h2 id="home-activity" className="text-sm font-semibold">
                  近期操作
                </h2>
                <Link
                  to="/workspace/system"
                  className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
                >
                  全部紀錄
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
              <div className="rounded-2xl border border-border bg-card px-4 py-1.5 shadow-soft">
                <ActivityList events={summary.history} limit={6} />
              </div>
            </section>
          )}
        </div>

        <aside className="grid content-start gap-8">
          <section aria-labelledby="home-upcoming">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="home-upcoming" className="text-sm font-semibold">
                接下來的安排
              </h2>
              <Link
                to="/workspace/calendar"
                className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
              >
                開啟行事曆
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
            {summary.events.length ? (
              <ol className="grid gap-2">
                {summary.events.map((event) => {
                  const start = taipeiParts(event.startsAt);
                  return (
                    <li key={event.id}>
                      <Link
                        to="/workspace/calendar"
                        aria-label={`${event.title || "已確認預約"}，${formatTaipei(event.startsAt)}`}
                        className="flex items-center gap-3.5 rounded-2xl border border-border bg-card p-3 shadow-soft transition-[border-color,transform] hover:-translate-y-px hover:border-primary/25"
                      >
                        <span className="grid w-12 shrink-0 place-items-center rounded-xl bg-accent py-1.5 leading-none text-accent-foreground">
                          <span className="text-[11px] opacity-70">{start.month}月</span>
                          <span className="mt-1 text-lg font-semibold tabular-nums">
                            {start.day}
                          </span>
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {event.title || "已確認預約"}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {formatTaipei(event.startsAt, "weekdayTime")}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="rounded-2xl bg-card/60 px-4 py-6 text-center text-sm text-muted-foreground">
                目前沒有已確認的行程。
              </p>
            )}
          </section>

          {summary.pages.length > 0 && (
            <section aria-labelledby="home-internal">
              <h2 id="home-internal" className="mb-3 text-sm font-semibold">
                內部資料
              </h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {summary.pages.map((page) => (
                  <li key={page.slug}>
                    <a
                      href={`/zh/pages/${page.slug}`}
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

export function Stat({
  icon: Icon,
  label,
  value,
  href,
  highlight,
}: {
  icon: LucideIcon;
  label: string;
  value: number | string;
  href?: string;
  highlight?: boolean;
}) {
  const body = (
    <>
      <span className="flex items-center justify-between">
        <span
          className={cn(
            "grid size-9 place-items-center rounded-full",
            highlight ? "bg-marker text-foreground" : "bg-accent text-accent-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden />
        </span>
        {href && (
          <ArrowUpRight
            className="size-4 text-muted-foreground opacity-0 transition-[opacity,transform] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
            aria-hidden
          />
        )}
      </span>
      <span className="mt-3 block text-2xl leading-none font-semibold tracking-tight tabular-nums sm:mt-4 sm:text-[28px]">
        {value}
      </span>
      <span className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        {highlight && <span className="size-1.5 rounded-full bg-primary" aria-hidden />}
        {label}
      </span>
    </>
  );
  const card =
    "group block rounded-2xl border border-border bg-card p-3.5 shadow-soft transition-[border-color,box-shadow,transform] duration-200 sm:p-5";
  return href ? (
    <Link
      {...workspaceLinkProps(href)}
      className={cn(card, "hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-float")}
    >
      {body}
    </Link>
  ) : (
    <div className={card}>{body}</div>
  );
}

export function Shortcut({
  href,
  icon: Icon,
  label,
  attention,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  attention?: boolean;
}) {
  return (
    <Link
      {...workspaceLinkProps(href)}
      className="group relative flex h-full flex-col items-center gap-2 rounded-2xl border border-border bg-card px-2 py-4 text-center shadow-soft transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-float active:scale-[0.98] motion-reduce:hover:translate-y-0 xl:flex-row xl:px-4 xl:text-left"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <span className="text-[13px] font-medium xl:text-sm">{label}</span>
      {attention && (
        <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-primary" aria-hidden />
      )}
    </Link>
  );
}
