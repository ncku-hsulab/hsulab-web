import {
  CalendarClock,
  CalendarDays,
  FileText,
  FlaskConical,
  Lock,
  Megaphone,
  Newspaper,
  PenLine,
  SquareTerminal,
} from "lucide-react";
import { Button } from "@ncku-hsulab/ui/button";
import { NavigationRow, ProfileRow, Row, Section } from "@ncku-hsulab/ui/list";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { hasLevel } from "@/features/auth/lib/website-level";
import { actionLabels, kindLabels } from "@/features/workspace/lib/audit-labels";
import { taipeiParts } from "@/features/workspace/lib/format-date";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";
import { SetupCard } from "@/features/getting-started/components/setup-card";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";

type Summary = NonNullable<WorkspaceSummary["summary"]>;

const draftKinds = { blog: "文章", news: "消息", page: "頁面" } as const;
const draftIcons = { blog: Newspaper, news: Megaphone, page: FileText } as const;

const dayKey = (d: ReturnType<typeof taipeiParts>) => `${d.year}-${d.month}-${d.day}`;

/** The greeting for the hour (Taipei time). */
function greeting(hour: number) {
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

/** 12 月 6 日 星期六: the greeting's one line (Taipei time, same on server and client). */
function todayLine(now: Date) {
  const day = taipeiParts(now);
  return `${Number(day.month)} 月 ${Number(day.day)} 日 星期${day.weekday}`;
}

/** 今天 14:00, 明天 09:30, 昨天 18:10, or 12/9 週二 10:00. */
function whenLabel(value: string, now: Date) {
  const at = taipeiParts(value);
  const shifted = (days: number) =>
    dayKey(taipeiParts(new Date(now.getTime() + days * 86_400_000)));
  if (dayKey(at) === shifted(0)) return `今天 ${at.time}`;
  if (dayKey(at) === shifted(1)) return `明天 ${at.time}`;
  if (dayKey(at) === shifted(-1)) return `昨天 ${at.time}`;
  return `${Number(at.month)}/${Number(at.day)} 週${at.weekday} ${at.time}`;
}

/**
 * 總覽 (DESIGN.md §2, §7): what waits on this person, what is next, the usual ways to start
 * something, and (administrators) what changed lately. Quiet when there is nothing to do.
 */
export function DashboardPage({
  identity,
  summary,
}: Pick<WorkspaceSummary, "identity" | "summary">) {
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
  const moreDrafts = summary.drafts - summary.recentDrafts.length;
  const member = identity?.state === "authenticated" ? identity.member : null;
  const name = member?.displayName.trim() ?? "";

  return (
    <>
      <PageHeader title="總覽" phoneTitle="large" />
      {/* The greeting, as the account card tops iOS Settings: who is here and what day it is. */}
      <Section label="問候">
        <ProfileRow
          avatar={
            <MemberAvatar
              memberId={member?.id}
              hasPhoto={Boolean(member?.id)}
              name={name || "?"}
              className="size-12 text-base"
            />
          }
          name={
            <span suppressHydrationWarning>
              {greeting(taipeiParts(now).hour)}
              {name && `，${name}`}
            </span>
          }
          subtitle={<span suppressHydrationWarning>{todayLine(now)}</span>}
        />
      </Section>
      <SetupCard />

      {(summary.pending > 0 || summary.recentDrafts.length > 0) && (
        <Section caption="待處理">
          {summary.pending > 0 && (
            <NavigationRow
              icon={CalendarClock}
              title="預約等你回覆"
              value={`${summary.pending} 筆`}
              href="/workspace/calendar"
            />
          )}
          {summary.recentDrafts.map((entry) => (
            <NavigationRow
              key={entry.id}
              icon={draftIcons[entry.kind]}
              title={entry.title}
              value={`${draftKinds[entry.kind]}草稿`}
              href={`/workspace/content?kind=${entry.kind}&id=${encodeURIComponent(entry.id)}`}
            />
          ))}
          {moreDrafts > 0 && (
            <NavigationRow title="其他草稿" value={`${moreDrafts} 篇`} href="/workspace/publish" />
          )}
        </Section>
      )}

      <Section caption="接下來">
        {summary.events.length ? (
          summary.events.map((event) => (
            <NavigationRow
              key={event.id}
              title={event.title || "已確認預約"}
              value={<span suppressHydrationWarning>{whenLabel(event.startsAt, now)}</span>}
              href="/workspace/calendar"
            />
          ))
        ) : (
          <NavigationRow
            icon={CalendarDays}
            title="行事曆"
            subtitle="30 天內沒有行程"
            href="/workspace/calendar"
          />
        )}
      </Section>

      <Section caption="新增">
        <NavigationRow
          icon={PenLine}
          title="撰寫文章"
          href="/workspace/content?kind=blog&create=true"
        />
        {editor && (
          <NavigationRow
            icon={Megaphone}
            title="發布消息"
            href="/workspace/content?kind=news&create=true"
          />
        )}
        <NavigationRow
          icon={FlaskConical}
          title="新增成果"
          href="/workspace/publications?create=true"
        />
        <NavigationRow icon={SquareTerminal} title="讓 AI agent 加入" href="/workspace/cli#agent" />
      </Section>

      {summary.pages.length > 0 && (
        <Section caption="內部資料">
          {summary.pages.map((page) => (
            <NavigationRow
              key={page.slug}
              icon={FileText}
              title={page.navigationLabel || page.title}
              href={`/zh/pages/${page.slug}`}
              external
            />
          ))}
        </Section>
      )}

      {summary.canManage && summary.history.length > 0 && (
        <Recent history={summary.history} now={now} />
      )}
    </>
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

/** The latest changes (administrators), one row per item, then the whole log. */
function Recent({ history, now }: { history: Summary["history"]; now: Date }) {
  return (
    <Section caption="最近更新">
      {groupHistory(history)
        .slice(0, 6)
        .map((group) => {
          const first = group.events[0]!;
          const actions = [
            ...new Set(group.events.map((event) => actionLabels[event.action] ?? event.action)),
          ];
          const title =
            first.kind === "site-seo"
              ? (kindLabels[first.kind] ?? "網站設定")
              : (first.target ?? "已刪除的項目");
          return (
            <Row
              key={first.id}
              label={title}
              detail={[actions.slice(0, 2).join("、"), first.actor].filter(Boolean).join(" · ")}
              value={
                <time dateTime={first.createdAt} className="tabular-nums" suppressHydrationWarning>
                  {whenLabel(first.createdAt, now)}
                </time>
              }
            />
          );
        })}
      <NavigationRow title="全部紀錄" href="/workspace/activity" />
    </Section>
  );
}
