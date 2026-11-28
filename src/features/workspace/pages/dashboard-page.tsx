import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { Link, useRouter } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, FlaskConical, Lock, Megaphone, PenLine } from "lucide-react";
import type { ReactNode } from "react";
import { DraftDeletion } from "@/features/content/components/draft-deletion";
import { hasLevel } from "@/features/auth/lib/website-level";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EmptyState, Page } from "@/features/workspace/components/page-layout";
import { actionLabels, kindLabels } from "@/features/workspace/lib/audit-labels";
import { formatTaipei, taipeiParts } from "@/features/workspace/lib/format-date";
import { AgentPromptButton } from "@/features/cli/components/agent-prompt-button";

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

type Summary = NonNullable<WorkspaceSummary["summary"]>;

const draftKinds = { blog: "文章", news: "消息", page: "頁面" } as const;
const linkClass =
  "inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground";

/**
 * The workspace landing page, read like a lab notebook: what needs you, what is next, and
 * what changed lately; the sidebar and tab bar do the navigating.
 */
export function DashboardPage({
  identity,
  summary,
}: Pick<WorkspaceSummary, "identity" | "summary">) {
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

  const now = new Date();
  const editor = hasLevel(summary.level, "editor");
  const showHistory = summary.canManage && summary.history.length > 0;

  return (
    <Page className="max-w-5xl max-lg:pt-5">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] text-muted-foreground tabular-nums" suppressHydrationWarning>
            {formatTaipei(now, "monthDay")}
          </p>
          <h1
            className="mt-1 text-[26px] leading-tight font-semibold tracking-tight text-balance sm:text-[30px]"
            suppressHydrationWarning
          >
            {greeting(taipeiParts(now).hour)}
            {name ? `，${name}` : ""}
          </h1>
        </div>
        <nav aria-label="新增" className="flex flex-wrap gap-1.5">
          <Link
            to="/workspace/content"
            search={{ kind: "blog", create: true }}
            className={actionClass(true)}
          >
            <PenLine aria-hidden />
            撰寫文章
          </Link>
          {editor && (
            <Link
              to="/workspace/content"
              search={{ kind: "news", create: true }}
              className={actionClass()}
            >
              <Megaphone aria-hidden />
              發布消息
            </Link>
          )}
          <Link to="/workspace/publications" search={{ create: true }} className={actionClass()}>
            <FlaskConical aria-hidden />
            新增成果
          </Link>
        </nav>
      </header>

      {/* Phones read 待處理, 接下來, 最近更新 in turn; wide screens put 接下來 on the right. */}
      <div className="mt-8 grid gap-10 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[auto_1fr] lg:gap-x-14">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Todo summary={summary} />
        </div>
        <div className="grid min-w-0 content-start gap-10 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Upcoming events={summary.events} />
          {summary.pages.length > 0 && (
            <Section title="內部資料">
              <ul className="divide-y divide-border">
                {summary.pages.map((page) => (
                  <li key={page.slug}>
                    <a
                      href={`/zh/pages/${page.slug}`}
                      className="group flex min-h-11 items-center justify-between gap-3 py-2 text-[14px]"
                    >
                      <span className="truncate group-hover:underline group-hover:underline-offset-4">
                        {page.navigationLabel || page.title}
                      </span>
                      <ArrowUpRight
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
        {showHistory && (
          <div className="min-w-0 lg:col-start-1 lg:row-start-2">
            <Recent history={summary.history} />
          </div>
        )}
      </div>

      <AgentStrip />
    </Page>
  );
}

/** The writing actions: compact pills, only the first filled. */
const actionClass = (primary = false) =>
  cn(
    "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:h-10 [&_svg]:size-4",
    primary
      ? "bg-primary text-primary-foreground hover:bg-primary/90"
      : "text-foreground hover:bg-muted",
  );

function Section({
  title,
  link,
  children,
}: {
  title: string;
  link?: ReactNode;
  children: ReactNode;
}) {
  const id = `home-${title}`;
  return (
    <section aria-labelledby={id} className="min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-3 border-b border-border pb-2">
        <h2 id={id} className="text-[15px] font-semibold">
          {title}
        </h2>
        {link}
      </div>
      {children}
    </section>
  );
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="py-3 text-[14px] text-muted-foreground">{children}</p>;
}

/** What needs this person: booking replies and drafts they can finish. */
function Todo({ summary }: { summary: Summary }) {
  const router = useRouter();
  const moreDrafts = summary.drafts - summary.recentDrafts.length;
  const empty = summary.pending === 0 && summary.drafts === 0;
  return (
    <Section title="待處理">
      {empty ? (
        <Quiet>目前沒有需要你處理的事。</Quiet>
      ) : (
        <ul className="divide-y divide-border">
          {summary.pending > 0 && (
            <li>
              <Link
                to="/workspace/calendar"
                className="group flex min-h-12 items-center gap-3 py-2.5 text-[14px]"
              >
                <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="font-medium tabular-nums">{summary.pending}</span> 筆預約等你回覆
                </span>
                <span className={linkClass}>
                  回覆
                  <ArrowRight
                    className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                    aria-hidden
                  />
                </span>
              </Link>
            </li>
          )}
          {summary.recentDrafts.map((entry) => (
            <li key={entry.id} className="flex min-h-12 items-center gap-3 py-1.5">
              <span className="w-9 shrink-0 text-[12px] text-muted-foreground">
                {draftKinds[entry.kind]}
              </span>
              <Link
                to="/workspace/content"
                search={{ kind: entry.kind, id: entry.id }}
                className="min-w-0 flex-1 truncate text-[14px] hover:underline hover:underline-offset-4"
                title={entry.title}
              >
                {entry.title}
              </Link>
              <span className="shrink-0 text-[12px] text-muted-foreground max-sm:hidden">草稿</span>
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
          {moreDrafts > 0 && (
            <li>
              <Link to="/workspace/publish" className={cn(linkClass, "min-h-11 py-2.5")}>
                還有 {moreDrafts} 篇草稿
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </li>
          )}
        </ul>
      )}
    </Section>
  );
}

function Upcoming({ events }: { events: Summary["events"] }) {
  return (
    <Section
      title="接下來"
      link={
        <Link to="/workspace/calendar" className={linkClass}>
          行事曆
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      }
    >
      {events.length ? (
        <ol className="divide-y divide-border">
          {events.map((event) => {
            const start = taipeiParts(event.startsAt);
            return (
              <li key={event.id}>
                <Link
                  to="/workspace/calendar"
                  className="grid min-h-12 grid-cols-[4.25rem_minmax(0,1fr)] items-baseline gap-3 py-2.5"
                >
                  <span className="font-mono text-[12.5px] leading-5 text-muted-foreground tabular-nums">
                    {start.month}/{start.day}
                    <span className="block">
                      週{start.weekday} {start.time}
                    </span>
                  </span>
                  <span className="truncate text-[14px] leading-5 font-medium">
                    {event.title || "已確認預約"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <Quiet>接下來 30 天沒有已確認的行程。</Quiet>
      )}
    </Section>
  );
}

/** The activity log's newest lines, compact: time, what happened, to which item. */
function Recent({ history }: { history: Summary["history"] }) {
  return (
    <Section
      title="最近更新"
      link={
        <Link to="/workspace/activity" className={linkClass}>
          全部紀錄
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      }
    >
      <ol className="relative">
        {history.slice(0, 6).map((event) => (
          <li
            key={event.id}
            className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-2 py-2 text-[14px] sm:gap-3"
          >
            <time
              dateTime={event.createdAt}
              className="font-mono text-[12px] text-muted-foreground tabular-nums"
            >
              {formatTaipei(event.createdAt, "short")}
            </time>
            <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere] sm:line-clamp-1">
              <span className="text-muted-foreground">
                {actionLabels[event.action] ?? event.action}
                {kindLabels[event.kind] ? ` · ${kindLabels[event.kind]}` : ""}
              </span>{" "}
              {/* Site settings have no item; anything else without a title was deleted. */}
              {event.kind !== "site-seo" && (
                <span title={event.target ?? undefined}>{event.target ?? "已刪除的項目"}</span>
              )}
              {event.actor && event.actor !== event.target && (
                <span className="text-muted-foreground/80"> — {event.actor}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** A low-key pointer to the CLI, for people who would rather hand the work to an agent. */
function AgentStrip() {
  return (
    <aside
      aria-labelledby="home-cli"
      className="mt-12 flex flex-col gap-4 border-t border-border pt-6 lg:mt-14 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="min-w-0">
        <p id="home-cli" className="text-[14px] font-medium">
          在終端機寫內容，或交給 AI agent
        </p>
        <code className="mt-1.5 block truncate font-mono text-[12.5px] text-muted-foreground">
          <span aria-hidden className="select-none">
            ${" "}
          </span>
          hsulab site content create --file post.md
        </code>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <AgentPromptButton tone="quiet" />
        <Link to="/workspace/cli" className={linkClass}>
          了解命令列工具
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </aside>
  );
}
