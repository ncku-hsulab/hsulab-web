import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { Link, useRouter } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  FlaskConical,
  Lock,
  Megaphone,
  PenLine,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { DraftDeletion } from "@/features/content/components/draft-deletion";
import { hasLevel } from "@/features/auth/lib/website-level";
import { Button } from "@ncku-hsulab/ui/button";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { cn } from "@/lib/utils";
import { actionLabels, kindLabels } from "@/features/workspace/lib/audit-labels";
import { taipeiParts } from "@/features/workspace/lib/format-date";
import { HomeMasthead, Rise } from "@/features/workspace/components/home-masthead";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";
import { SetupCard } from "@/features/getting-started/components/setup-card";
import { useGettingStarted } from "@/features/getting-started/components/getting-started-provider";

/** 12 月 6 日 星期六: the title's one line (Taipei time, same on server and client). */
function todayLine(now: Date) {
  const day = taipeiParts(now);
  return `${Number(day.month)} 月 ${Number(day.day)} 日 星期${day.weekday}`;
}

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

/** One sentence under the greeting: what today holds, in plain words. */
function statusLine(summary: Summary) {
  const parts = [
    summary.pending > 0 && `${summary.pending} 筆預約等你回覆`,
    summary.drafts > 0 && `${summary.drafts} 篇草稿還沒發布`,
    summary.events.length > 0 && `接下來有 ${summary.events.length} 個行程`,
  ].filter(Boolean);
  return parts.length ? `${parts.join("，")}。` : "今天沒有待辦，也沒有行程。";
}

const draftKinds = { blog: "文章", news: "消息", page: "頁面" } as const;
const linkClass =
  "inline-flex items-center gap-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground";

/**
 * The workspace landing page, read like a lab notebook: what needs you, what is next, and
 * what changed lately; the sidebar and tab bar do the navigating. A real overview, not a list
 * of groups (2026-12-07): the shell's title and date line, 完成設定 right under them, then the
 * masthead and panels as they were before the shared UI package.
 */
export function DashboardPage({
  identity,
  summary,
}: Pick<WorkspaceSummary, "identity" | "summary">) {
  const name = identity?.state === "authenticated" ? identity.member?.displayName : undefined;

  if (!summary)
    return (
      <>
        <PageHeader title="總覽" />
        <EmptyState
          icon={<Lock />}
          title={identity?.state === "authenticated" ? "帳號尚未關聯成員檔案" : "暫時無法驗證登入"}
          info={
            identity?.state === "authenticated"
              ? "請聯絡網站管理員建立或綁定你的成員檔案。"
              : "登入狀態可能已過期，請重新登入。"
          }
          action={
            <Button asChild>
              <a href={workspaceSignInPath("/workspace")}>重新登入</a>
            </Button>
          }
        />
      </>
    );

  const now = new Date();
  const editor = hasLevel(summary.level, "editor");
  const showHistory = summary.canManage && summary.history.length > 0;

  return (
    <>
      <PageHeader
        title="總覽"
        phoneTitle="large"
        subtitle={<span suppressHydrationWarning>{todayLine(now)}</span>}
      />
      <SetupSlot />
      <HomeMasthead
        greeting={`${greeting(taipeiParts(now).hour)}${name ? `，${name}` : ""}`}
        status={statusLine(summary)}
        events={summary.events}
        actions={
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
        }
      />

      <div className="mt-10 grid gap-4 md:grid-cols-2 lg:mt-12">
        <Rise index={0} className="flex min-w-0">
          <Todo summary={summary} />
        </Rise>
        <Rise index={1} className="flex min-w-0">
          <Upcoming events={summary.events} />
        </Rise>
      </div>

      {summary.pages.length > 0 && (
        <Rise index={2}>
          <nav
            aria-label="內部資料"
            className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-[13.5px]"
          >
            <span className="text-muted-foreground">內部資料</span>
            {summary.pages.map((page) => (
              <a
                key={page.slug}
                href={`/zh/pages/${page.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:underline hover:underline-offset-4"
              >
                {page.navigationLabel || page.title}
                <ArrowUpRight className="size-3.5 text-muted-foreground" aria-hidden />
              </a>
            ))}
          </nav>
        </Rise>
      )}

      {showHistory && (
        <Rise index={3} className="mt-14">
          <Recent history={summary.history} />
        </Rise>
      )}
    </>
  );
}

/** The writing actions: compact pills, only the first filled. */
const actionClass = (primary = false) =>
  cn(
    "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring pointer-coarse:h-10 [&_svg]:size-4",
    primary
      ? "bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-primary-foreground focus-visible:-outline-offset-4"
      : "text-foreground hover:bg-muted",
  );

/** A soft panel: title with its count and link, then rows or a designed empty state. */
function Panel({
  title,
  count,
  link,
  children,
}: {
  title: string;
  count?: number;
  link?: ReactNode;
  children: ReactNode;
}) {
  const id = `home-${title}`;
  return (
    <section
      aria-labelledby={id}
      className="flex min-h-56 flex-1 flex-col rounded-[24px] bg-muted/70 px-5 pt-5 pb-3 sm:px-6"
    >
      <div className="mb-2 flex items-center gap-2">
        <h2 id={id} className="text-[15px] font-semibold">
          {title}
        </h2>
        {count !== undefined && count > 0 && (
          <span className="rounded-full bg-foreground px-2 text-[12px] leading-5 font-medium text-background tabular-nums">
            {count}
          </span>
        )}
        <span className="ml-auto">{link}</span>
      </div>
      {children}
    </section>
  );
}

/** An empty panel says so calmly and offers the next useful thing. */
function Calm({ icon, text, action }: { icon: ReactNode; text: string; action: ReactNode }) {
  return (
    <div className="my-auto flex flex-col items-start gap-3 py-6">
      <span
        aria-hidden
        className="grid size-10 place-items-center rounded-full bg-background text-muted-foreground [&_svg]:size-[18px]"
      >
        {icon}
      </span>
      <p className="text-[14px] text-muted-foreground">{text}</p>
      {action}
    </div>
  );
}

const rowClass =
  "group flex min-h-12 items-center gap-3 rounded-xl px-2 -mx-2 text-[14px] transition-colors hover:bg-background/80";

/** What needs this person: booking replies and drafts they can finish. */
function Todo({ summary }: { summary: Summary }) {
  const router = useRouter();
  const moreDrafts = summary.drafts - summary.recentDrafts.length;
  const empty = summary.pending === 0 && summary.drafts === 0;
  return (
    <Panel title="待處理" count={summary.pending + summary.drafts}>
      {empty ? (
        <Calm
          icon={<Check />}
          text="目前沒有需要你處理的事。"
          action={
            <Link
              to="/workspace/content"
              search={{ kind: "blog", create: true }}
              className={linkClass}
            >
              寫一篇新文章
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          }
        />
      ) : (
        <ul>
          {summary.pending > 0 && (
            <li>
              <Link to="/workspace/calendar" className={rowClass}>
                <span className="size-2 shrink-0 rounded-full bg-[var(--marker)]" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="font-medium tabular-nums">{summary.pending}</span> 筆預約等你回覆
                </span>
                <ArrowRight
                  className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                  aria-hidden
                />
              </Link>
            </li>
          )}
          {summary.recentDrafts.map((entry) => (
            <li key={entry.id} className={cn(rowClass, "hover:bg-background/80")}>
              <span className="w-9 shrink-0 text-[12px] text-muted-foreground">
                {draftKinds[entry.kind]}
              </span>
              <Link
                to="/workspace/content"
                search={{ kind: entry.kind, id: entry.id }}
                className="min-w-0 flex-1 truncate hover:underline hover:underline-offset-4"
                title={entry.title}
              >
                {entry.title}
              </Link>
              <DraftDeletion
                menu={false}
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
            <li className="pt-1">
              <Link to="/workspace/publish" className={linkClass}>
                還有 {moreDrafts} 篇草稿
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </li>
          )}
        </ul>
      )}
    </Panel>
  );
}

function Upcoming({ events }: { events: Summary["events"] }) {
  return (
    <Panel
      title="接下來"
      count={events.length}
      link={
        <Link to="/workspace/calendar" className={linkClass}>
          行事曆
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      }
    >
      {events.length ? (
        <ol>
          {events.map((event) => {
            const start = taipeiParts(event.startsAt);
            return (
              <li key={event.id}>
                <Link to="/workspace/calendar" className={rowClass}>
                  <span className="w-[4.5rem] shrink-0 font-mono text-[12px] leading-4 text-muted-foreground tabular-nums">
                    {start.month}/{start.day} 週{start.weekday}
                    <span className="block">{start.time}</span>
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {event.title || "已確認預約"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <Calm
          icon={<CalendarDays />}
          text="接下來 30 天沒有已確認的行程。"
          action={
            <Link to="/workspace/calendar" className={linkClass}>
              開放預約時段
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          }
        />
      )}
    </Panel>
  );
}

/** Consecutive changes to the same item by the same person read as one line. */
function groupHistory(history: Summary["history"]) {
  const groups: { events: Summary["history"] }[] = [];
  for (const event of history) {
    const last = groups.at(-1)?.events[0];
    if (
      last &&
      last.kind === event.kind &&
      last.target === event.target &&
      last.actor === event.actor &&
      event.kind !== "site-seo"
    )
      groups.at(-1)!.events.push(event);
    else groups.push({ events: [event] });
  }
  return groups;
}

/** The day a group happened, as a heading: 今天, 昨天, or the date. */
function dayLabel(value: string) {
  const day = taipeiParts(value);
  const today = taipeiParts(new Date());
  const yesterday = taipeiParts(new Date(Date.now() - 86_400_000));
  const key = (d: typeof day) => `${d.year}-${d.month}-${d.day}`;
  if (key(day) === key(today)) return "今天";
  if (key(day) === key(yesterday)) return "昨天";
  return `${Number(day.month)} 月 ${Number(day.day)} 日 · 週${day.weekday}`;
}

/** The activity log as a timeline: days as sticky headings, one line per item. */
function Recent({ history }: { history: Summary["history"] }) {
  const groups = groupHistory(history).slice(0, 8);
  const days: { label: string; groups: typeof groups }[] = [];
  for (const group of groups) {
    const label = dayLabel(group.events[0]!.createdAt);
    if (days.at(-1)?.label === label) days.at(-1)!.groups.push(group);
    else days.push({ label, groups: [group] });
  }
  return (
    <section aria-labelledby="home-recent" className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="home-recent" className="text-[15px] font-semibold">
          最近更新
        </h2>
        <Link to="/workspace/activity" className={linkClass}>
          全部紀錄
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      {days.map((day) => (
        <div key={day.label} className="relative">
          <h3 className="sticky top-(--sticky-top) z-10 -mx-1 bg-background/90 px-1 py-2 text-[12.5px] font-medium tracking-wide text-muted-foreground backdrop-blur-sm">
            {day.label}
          </h3>
          <ol className="relative ml-[5px] border-l border-foreground/12 pb-2">
            {day.groups.map((group) => {
              const first = group.events[0]!;
              const actions = [
                ...new Set(group.events.map((e) => actionLabels[e.action] ?? e.action)),
              ];
              const title =
                first.kind === "site-seo"
                  ? (kindLabels[first.kind] ?? "網站設定")
                  : (first.target ?? "已刪除的項目");
              return (
                <li
                  key={first.id}
                  className="group relative flex min-h-11 items-center gap-3 py-1.5 pl-5 text-[14px]"
                >
                  <span
                    aria-hidden
                    className="absolute top-1/2 -left-[5px] size-[9px] -translate-y-1/2 rounded-full border-2 border-background bg-foreground/25 transition-colors group-hover:bg-[var(--marker)]"
                  />
                  <time
                    dateTime={first.createdAt}
                    className="w-11 shrink-0 font-mono text-[12px] text-muted-foreground tabular-nums"
                  >
                    {taipeiParts(first.createdAt).time}
                  </time>
                  <span className="min-w-0 flex-1 truncate" title={title}>
                    {title}
                  </span>
                  <span className="hidden shrink-0 items-center gap-1 sm:flex">
                    {actions.slice(0, 2).map((action) => (
                      <span
                        key={action}
                        className="max-w-40 truncate rounded-full bg-muted px-2 text-[12px] leading-[22px] text-muted-foreground"
                      >
                        {action}
                      </span>
                    ))}
                    {group.events.length > 1 && (
                      <span className="text-[12px] text-muted-foreground tabular-nums">
                        ×{group.events.length}
                      </span>
                    )}
                  </span>
                  {first.actor && (
                    <span
                      title={first.actor}
                      className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground"
                    >
                      {first.actor.slice(0, 1)}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </section>
  );
}

/**
 * 完成設定 under the title. It is known only after the page loads (it reads this device), so a
 * card that arrives then opens its row (admin.css) rather than shifting the page in one jump.
 */
function SetupSlot() {
  const value = useGettingStarted();
  const [shownAtMount] = useState(() => Boolean(value?.cardVisible));
  if (!value?.cardVisible) return null;
  return (
    <div className={shownAtMount ? undefined : "home-reveal"}>
      <div>
        <SetupCard />
      </div>
    </div>
  );
}
