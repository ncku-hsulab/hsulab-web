import { CheckCheck, Inbox } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AutoLoadRow } from "@ncku-hsulab/ui/auto-load-row";
import { GroupAction, Row, Section } from "@ncku-hsulab/ui/list";
import { useNavigate } from "@ncku-hsulab/ui/navigation/link";
import { LoadError, PageState } from "@ncku-hsulab/ui/loading";
import { EmptyState } from "@ncku-hsulab/ui/page-layout";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { StatusText } from "@ncku-hsulab/ui/status-text";
import { useNextPage } from "@/hooks/use-next-page";
import { rangeLabel } from "@/features/booking/lib/calendar-view";
import type { Subject, SubjectRecord } from "@/features/booking/lib/calendar-subject";
import {
  getBookingNotificationsFn,
  markAllNotificationsReadFn,
  markBookingNotificationReadFn,
} from "@/features/booking/server/notification.functions";
import { notifyWorkspaceBadgesChanged } from "@/features/workspace/lib/badge-events";
import { categories, isCategory } from "@/features/notifications/lib/topic";
import { CategoryTag } from "./category-tag";

type Page = Awaited<ReturnType<typeof getBookingNotificationsFn>>;
type Item = Page["notifications"][number];
/** `fresh`: unread when loaded; sections keep it so reading an item does not move it. */
export type Feed = {
  items: Item[];
  unreadCount: number;
  next: Page["nextCursor"];
  fresh: Set<string>;
};
const feedSkeleton = <ListSkeleton variant="two-line" rows={5} />;
const freshOf = (items: Item[]) => new Set(items.filter((item) => !item.readAt).map((i) => i.id));

const kinds: Record<string, string> = {
  REQUESTED: "邀請",
  CONFIRMED: "已確認",
  WITHDRAWN: "已撤回",
  DECLINED: "婉拒",
  CANCELED: "已取消",
  EXPIRED: "逾期",
  RESPONDED: "回覆",
  REMINDER: "提醒",
};
/** The meeting's state now, when it is no longer simply on. */
export const closedNames: Record<string, string> = {
  WITHDRAWN: "已撤回",
  DECLINED: "已婉拒",
  CANCELED: "已取消",
  EXPIRED: "已逾期",
  ENDED: "已結束",
};

const relative = new Intl.RelativeTimeFormat("zh-TW", { numeric: "auto" });
/** "剛剛", "3 小時前", "昨天", then a date. */
export function sentLabel(at: string, now = Date.now()) {
  const minutes = Math.round((now - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "剛剛";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 24 * 60) return relative.format(-Math.round(minutes / 60), "hour");
  if (minutes < 7 * 24 * 60) return relative.format(-Math.round(minutes / 1440), "day");
  return new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric" }).format(
    new Date(at),
  );
}

/** Where an item points and what it was, for the shared detail; null for other topics. */
export function itemSubject(item: Item): { subject: Subject; record: SubjectRecord } | null {
  if (item.reminder && !item.booking) {
    const startsAt = item.reminder.occurrenceAt ?? item.createdAt;
    const endsAt = item.reminder.occurrenceEnd ?? startsAt;
    return {
      subject: { eventId: item.reminder.eventId, at: item.reminder.occurrenceAt, startsAt, endsAt },
      record: {
        title: item.reminder.title || "（無標題）",
        category: item.reminder.category,
        startsAt,
        endsAt,
        allDay: item.reminder.allDay,
        location: item.reminder.location,
        status: "行程已刪除",
      },
    };
  }
  const booking = item.booking;
  if (!booking) return null;
  return {
    subject: { bookingId: booking.id, startsAt: booking.startsAt, endsAt: booking.endsAt },
    record: {
      title: booking.purpose,
      category: booking.category,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      allDay: false,
      location: booking.location,
      people: booking.otherMember || null,
      status: closedNames[booking.status ?? ""] ?? "你已不在這個會議",
    },
  };
}

/**
 * 動態: what is still current (30 days, subject not yet over), unread first. Tapping an
 * item marks it read and opens it; finished meetings are in 紀錄.
 */
export function ActivityFeed({
  version,
  opening,
  onUnread,
  onOpenSubject,
}: {
  /** Changes whenever the calendar reloads, so answers given elsewhere show here too. */
  version: unknown;
  opening: string | null;
  onUnread: (count: number) => void;
  onOpenSubject: (key: string, subject: Subject, record: SubjectRecord) => void;
}) {
  const reduced = useReducedMotion();
  const navigate = useNavigate();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const more = useNextPage();
  const resetMore = more.reset;

  const reload = useCallback(async () => {
    try {
      const page = await getBookingNotificationsFn();
      resetMore();
      setFeed({
        items: page.notifications,
        unreadCount: page.unreadCount,
        next: page.nextCursor,
        fresh: freshOf(page.notifications),
      });
      setFailed(false);
      onUnread(page.unreadCount);
    } catch {
      setFailed(true);
    }
  }, [onUnread, resetMore]);
  const seen = useRef<unknown>(undefined);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    void reload();
  }, [version, reload]);

  // Older notifications load as the end of the feed comes near; each page once.
  const loadMore = (options?: { retry?: boolean }) => {
    const cursor = feed?.next;
    if (!cursor) return;
    void more.load(
      cursor,
      () => getBookingNotificationsFn({ data: cursor }),
      (page) => {
        setFeed((current) =>
          current
            ? {
                ...current,
                items: [...current.items, ...page.notifications],
                next: page.nextCursor,
                fresh: new Set([...current.fresh, ...freshOf(page.notifications)]),
              }
            : current,
        );
        return true;
      },
      options,
    );
  };

  const markRead = (item: Item) => {
    if (item.readAt || !feed) return;
    const unreadCount = Math.max(feed.unreadCount - 1, 0);
    setFeed({
      ...feed,
      unreadCount,
      items: feed.items.map((entry) =>
        entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry,
      ),
    });
    onUnread(unreadCount);
    void markBookingNotificationReadFn({ data: { id: item.id } })
      .then(() => notifyWorkspaceBadgesChanged())
      .catch(() => undefined);
  };

  if (failed && !feed)
    return <LoadError message="動態暫時無法讀取。" onRetry={() => void reload()} />;
  // One PageState at the root of every return below, so a placeholder that showed stays its
  // minimum and the feed fades in over it.
  if (!feed) return <PageState status="loading" skeleton={feedSkeleton} />;
  if (feed.items.length === 0)
    return (
      <PageState status="ready" skeleton={feedSkeleton}>
        <EmptyState
          icon={<Inbox />}
          title="沒有新的動態"
          info="30 天內、還沒結束的邀請、回覆、提醒與其他通知會出現在這裡；結束的會議在「紀錄」。"
        />
      </PageState>
    );

  const unread = feed.items.filter((item) => feed.fresh.has(item.id));
  const read = feed.items.filter((item) => !feed.fresh.has(item.id));
  const sections = [
    { key: "new", title: "新的", items: unread },
    { key: "earlier", title: unread.length ? "較早" : "", items: read },
  ].filter((section) => section.items.length);
  const markAll = async () => {
    setFeed({
      ...feed,
      unreadCount: 0,
      items: feed.items.map((item) => ({
        ...item,
        readAt: item.readAt ?? new Date().toISOString(),
      })),
    });
    onUnread(0);
    await markAllNotificationsReadFn().catch(() => undefined);
    notifyWorkspaceBadgesChanged();
  };
  let order = 0;
  return (
    <PageState status="ready" skeleton={feedSkeleton}>
      {sections.map((section, index) => (
        <Section
          key={section.key}
          caption={section.title || undefined}
          label={section.title || "動態"}
          action={
            section.key === "new" &&
            feed.unreadCount > 0 && (
              <GroupAction icon={CheckCheck} onClick={() => void markAll()}>
                全部標為已讀
              </GroupAction>
            )
          }
          footer={
            index === sections.length - 1 && !feed.next
              ? "顯示 30 天內、還沒結束的通知。"
              : undefined
          }
        >
          {section.items.map((item) => {
            const at = (
              <time dateTime={item.createdAt} className="text-[13px] tabular-nums">
                {sentLabel(item.createdAt)}
              </time>
            );
            const marker = item.readAt ? null : (
              <span className="block size-2.5 rounded-full bg-primary" />
            );
            const unreadLabel = (title: string) => (
              <span className={item.readAt ? "font-normal" : "font-semibold"}>
                {!item.readAt && <span className="sr-only">未讀，</span>}
                {title}
              </span>
            );
            const target = itemSubject(item);
            if (!target)
              return (
                <Row
                  key={item.id}
                  appear={!reduced}
                  index={order++}
                  marker={marker}
                  label={unreadLabel(item.title)}
                  detail={`${isCategory(item.category) ? categories[item.category].label : "通知"}${
                    item.body ? ` · ${item.body}` : ""
                  }`}
                  detailLines={2}
                  value={at}
                  tone="muted"
                  stack={false}
                  href={item.url}
                  onNavigate={() => {
                    markRead(item);
                    navigate(item.url);
                  }}
                />
              );
            const { subject, record } = target;
            const closed = item.booking ? closedNames[item.booking.status ?? ""] : undefined;
            return (
              <Row
                key={item.id}
                appear={!reduced}
                index={order++}
                marker={marker}
                label={unreadLabel(record.title)}
                badges={
                  <>
                    {closed && <StatusText tone="quiet" label={closed} />}
                    {item.booking?.awaitingMe && <StatusText tone="pending" label={"等你回覆"} />}
                  </>
                }
                detail={
                  <>
                    {record.category && (
                      <CategoryTag category={record.category} className="mr-2 align-[-1px]" />
                    )}
                    {(item.kind && kinds[item.kind]) ?? item.kind}
                    {item.actor ? ` · ${item.actor}` : ""}
                    <span className="ml-2 tabular-nums">
                      {rangeLabel(record.startsAt, record.endsAt, record.allDay)}
                    </span>
                  </>
                }
                value={at}
                tone="muted"
                stack={false}
                busy={opening === item.id}
                chevron={opening !== item.id}
                onClick={() => {
                  markRead(item);
                  onOpenSubject(item.id, subject, record);
                }}
              />
            );
          })}
        </Section>
      ))}
      <AutoLoadRow
        hasMore={Boolean(feed.next)}
        status={more.status}
        count={feed.items.length}
        onLoad={() => loadMore()}
        onRetry={() => loadMore({ retry: true })}
        errorText="無法載入更早的動態。"
        rootMargin="0px 0px 400px 0px"
      />
      <output aria-live="polite" className="sr-only">
        {more.status === "loading" ? "正在載入更早的動態…" : `已載入 ${feed.items.length} 則動態`}
      </output>
    </PageState>
  );
}
