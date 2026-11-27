import { CheckCheck, ChevronRight, Loader2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AutoLoadRow } from "@/components/ui/auto-load-row";
import { Button } from "@/components/ui/button";
import { useNextPage } from "@/hooks/use-next-page";
import { cn } from "@/lib/utils";
import { rangeLabel } from "@/features/booking/lib/calendar-view";
import type { Subject, SubjectRecord } from "@/features/booking/lib/calendar-subject";
import {
  getBookingNotificationsFn,
  markAllNotificationsReadFn,
  markBookingNotificationReadFn,
} from "@/features/booking/server/notification.functions";
import { notifyWorkspaceBadgesChanged } from "@/features/workspace/lib/badge-events";
import { workspaceLinkProps } from "@/features/workspace/lib/nav";
import { categories, isCategory } from "@/features/notifications/lib/topic";
import { Link } from "@tanstack/react-router";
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
    return (
      <div className="grid place-items-center gap-3 py-12 text-center">
        <p className="text-[13px] text-muted-foreground">動態暫時無法讀取。</p>
        <Button size="sm" variant="outline" onClick={() => void reload()}>
          重試
        </Button>
      </div>
    );
  if (!feed)
    return (
      <div className="grid gap-2" aria-busy="true" aria-label="讀取中">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-[72px] animate-pulse rounded-2xl bg-muted/60" />
        ))}
      </div>
    );
  if (feed.items.length === 0)
    return (
      <div className="grid place-items-center gap-2 px-6 py-14 text-center">
        <p className="text-[14px] font-medium">沒有新的動態</p>
        <p className="max-w-xs text-[13px] text-muted-foreground">
          30 天內、還沒結束的邀請、回覆、提醒與其他通知會出現在這裡；結束的會議在「紀錄」。
        </p>
      </div>
    );

  const unread = feed.items.filter((item) => feed.fresh.has(item.id));
  const read = feed.items.filter((item) => !feed.fresh.has(item.id));
  const sections = [
    { key: "new", title: "新的", items: unread },
    { key: "earlier", title: unread.length ? "較早" : "", items: read },
  ].filter((section) => section.items.length);
  let order = 0;
  return (
    <div className="grid gap-4">
      {sections.map((section) => (
        <section key={section.key} aria-label={section.title || "動態"} className="grid gap-2">
          <div className="flex min-h-8 items-center justify-between px-1">
            {section.title && (
              <h3 className="text-[12px] font-medium text-muted-foreground">{section.title}</h3>
            )}
            {section.key === "new" && feed.unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto"
                onClick={async () => {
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
                }}
              >
                <CheckCheck />
                全部標為已讀
              </Button>
            )}
          </div>
          <ul className="grid gap-2">
            {section.items.map((item) => {
              const target = itemSubject(item);
              const delay = reduced ? 0 : Math.min(order++, 8) * 0.03;
              if (!target)
                return (
                  <motion.li
                    key={item.id}
                    layout={!reduced}
                    initial={reduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay, type: "spring", stiffness: 420, damping: 38 }}
                  >
                    <OtherItem item={item} onOpen={() => markRead(item)} />
                  </motion.li>
                );
              const { subject, record } = target;
              const closed = item.booking ? closedNames[item.booking.status ?? ""] : undefined;
              return (
                <motion.li
                  key={item.id}
                  layout={!reduced}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay, type: "spring", stiffness: 420, damping: 38 }}
                >
                  <button
                    type="button"
                    disabled={opening === item.id}
                    onClick={() => {
                      markRead(item);
                      onOpenSubject(item.id, subject, record);
                    }}
                    className="flex w-full items-center gap-3 rounded-2xl bg-card p-3.5 text-left shadow-soft transition-transform active:scale-[0.99] motion-reduce:transition-none"
                  >
                    <span
                      className={cn(
                        "mt-1.5 size-2.5 shrink-0 self-start rounded-full transition-colors",
                        item.readAt ? "bg-transparent" : "bg-primary",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2.5 text-[12px] text-muted-foreground">
                        {!item.readAt && <span className="sr-only">未讀，</span>}
                        {record.category && (
                          <CategoryTag category={record.category} className="text-foreground" />
                        )}
                        {(item.kind && kinds[item.kind]) ?? item.kind}
                        {item.actor ? ` · ${item.actor}` : ""}
                        <span className="ml-auto tabular-nums">{sentLabel(item.createdAt)}</span>
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 block truncate text-[14.5px]",
                          item.readAt ? "font-normal" : "font-semibold",
                        )}
                      >
                        {record.title}
                      </span>
                      <span className="flex items-center gap-2 text-[12.5px] text-muted-foreground tabular-nums">
                        <span className="truncate">
                          {rangeLabel(record.startsAt, record.endsAt, record.allDay)}
                        </span>
                        {closed && (
                          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px]">
                            {closed}
                          </span>
                        )}
                        {item.booking?.awaitingMe && (
                          <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] text-warning">
                            等你回覆
                          </span>
                        )}
                      </span>
                    </span>
                    {opening === item.id ? (
                      <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    )}
                  </button>
                </motion.li>
              );
            })}
          </ul>
        </section>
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
      <p className="px-1 text-center text-[12px] text-muted-foreground">
        顯示 30 天內、還沒結束的通知；結束的會議在「紀錄」。
      </p>
    </div>
  );
}

/** Collaboration, membership and system notices: their own words and a link to the page. */
function OtherItem({ item, onOpen }: { item: Item; onOpen: () => void }) {
  return (
    <Link
      {...workspaceLinkProps(item.url)}
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-2xl bg-card p-3.5 text-left shadow-soft transition-transform active:scale-[0.99] motion-reduce:transition-none"
    >
      <span
        className={cn(
          "mt-1.5 size-2.5 shrink-0 self-start rounded-full transition-colors",
          item.readAt ? "bg-transparent" : "bg-primary",
        )}
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2.5 text-[12px] text-muted-foreground">
          {!item.readAt && <span className="sr-only">未讀，</span>}
          {isCategory(item.category) ? categories[item.category].label : "通知"}
          <span className="ml-auto tabular-nums">{sentLabel(item.createdAt)}</span>
        </span>
        <span
          className={cn(
            "mt-0.5 block truncate text-[14.5px]",
            item.readAt ? "font-normal" : "font-semibold",
          )}
        >
          {item.title}
        </span>
        <span className="block truncate text-[12.5px] text-muted-foreground">{item.body}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
