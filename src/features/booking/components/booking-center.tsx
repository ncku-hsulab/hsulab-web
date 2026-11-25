import { CalendarPlus, CheckCheck, Inbox } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CategoryTag } from "./category-tag";
import { cn } from "@/lib/utils";
import { rangeLabel } from "@/features/booking/lib/calendar-view";
import { acceptBookingFn, declineBookingFn } from "@/features/booking/server/booking.functions";
import { getBookingHistory } from "@/features/booking/server/calendar.functions";
import {
  getBookingNotificationsFn,
  markAllNotificationsReadFn,
  markBookingNotificationReadFn,
} from "@/features/booking/server/notification.functions";
import type { ActionResult, Calendar } from "@/features/booking/hooks/use-calendar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { Segmented } from "@/features/workspace/components/segmented";
import type { Detail } from "./event-details";

type Tab = "invitations" | "organizing" | "activity" | "history";
type Notifications = Awaited<ReturnType<typeof getBookingNotificationsFn>>;
type History = Awaited<ReturnType<typeof getBookingHistory>>;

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
const historyNames: Record<string, string> = {
  WITHDRAWN: "已撤回",
  DECLINED: "已婉拒",
  CANCELED: "已取消",
  EXPIRED: "已逾期",
  ENDED: "已結束",
};

/** A quiet empty state; where there is a next step, it offers it. */
function Empty({
  text,
  action,
}: {
  text: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="grid place-items-center gap-3 px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-muted/70">
        <Inbox className="size-5 text-muted-foreground" aria-hidden />
      </span>
      <p className="text-[13px] text-muted-foreground">{text}</p>
      {action && (
        <Button size="sm" onClick={action.onClick}>
          <CalendarPlus />
          {action.label}
        </Button>
      )}
    </div>
  );
}

/** "預約": what waits for me, what I organize, notifications and history. */
export function BookingCenter({
  calendar,
  run,
  onOpen,
  onCompose,
}: {
  calendar: Calendar;
  run: (action: () => Promise<ActionResult>, success: string) => Promise<boolean>;
  onOpen: (detail: Detail) => void;
  onCompose: () => void;
}) {
  const reduced = useReducedMotion();
  const order: Tab[] = ["invitations", "organizing", "activity", "history"];
  const [tab, setTab] = useState<{ value: Tab; direction: number }>({
    value: calendar.invitations.length ? "invitations" : "organizing",
    direction: 1,
  });
  const [notifications, setNotifications] = useState<Notifications | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (tab.value === "activity" && !notifications)
      void getBookingNotificationsFn()
        .then(setNotifications)
        .catch(() => undefined);
    if (tab.value === "history" && !history)
      void getBookingHistory()
        .then(setHistory)
        .catch(() => undefined);
  }, [tab.value, notifications, history]);

  const answer = async (bookingId: string, accept: boolean) => {
    setBusy(bookingId);
    await run(
      () => (accept ? acceptBookingFn : declineBookingFn)({ data: { bookingId } }),
      accept ? "已接受邀請" : "已婉拒邀請",
    );
    setBusy("");
  };

  const unread = calendar.unreadCount;
  return (
    // Same side gutter as the page header (16px on phones, 24px with the wide frame's 20px).
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 lg:px-1">
      <div className="flex items-center">
        <Segmented
          variant="plain"
          label="預約分類"
          value={tab.value}
          options={[
            {
              value: "invitations",
              label: calendar.invitations.length
                ? `待回覆 · ${calendar.invitations.length}`
                : "待回覆",
            },
            { value: "organizing", label: "我發起的" },
            { value: "activity", label: unread ? `動態 · ${unread}` : "動態" },
            { value: "history", label: "紀錄" },
          ]}
          onChange={(value) =>
            setTab({ value, direction: order.indexOf(value) > order.indexOf(tab.value) ? 1 : -1 })
          }
        />
      </div>
      <div className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <AnimatePresence mode="popLayout" initial={false} custom={tab.direction}>
          <motion.div
            key={tab.value}
            custom={tab.direction}
            initial={reduced ? false : { opacity: 0, x: tab.direction * 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -tab.direction * 32 }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            className="grid gap-2 pb-6"
          >
            {tab.value === "invitations" &&
              (calendar.invitations.length === 0 ? (
                <Empty
                  text="目前沒有等你回覆的邀請。"
                  action={{ label: "找人約時間", onClick: onCompose }}
                />
              ) : (
                calendar.invitations.map((invitation, index) => (
                  <motion.article
                    key={invitation.bookingId}
                    initial={reduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: reduced ? 0 : index * 0.04 }}
                    className="rounded-2xl bg-card p-4 shadow-soft"
                  >
                    <button
                      type="button"
                      onClick={() => onOpen({ kind: "invitation", invitation })}
                      className="block w-full text-left"
                    >
                      <p className="flex flex-wrap items-center gap-x-2.5 text-[12px] text-muted-foreground">
                        <CategoryTag category={invitation.category} className="text-foreground" />
                        {invitation.from} 邀請你
                      </p>
                      <h3 className="mt-0.5 text-[16px] font-semibold">{invitation.purpose}</h3>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">
                        {rangeLabel(invitation.startsAt, invitation.endsAt, false)}
                        {invitation.location ? ` · ${invitation.location}` : ""}
                      </p>
                      {invitation.participants.length > 1 && (
                        <span className="mt-2 flex -space-x-1.5">
                          {invitation.participants.slice(0, 6).map((person) => (
                            <MemberAvatar
                              key={person.id}
                              memberId={person.id}
                              name={person.name}
                              hasPhoto={person.hasPhoto}
                              className="size-6 text-[10px] ring-2 ring-card"
                            />
                          ))}
                        </span>
                      )}
                    </button>
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy === invitation.bookingId}
                        onClick={() => void answer(invitation.bookingId, true)}
                      >
                        接受
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === invitation.bookingId}
                        onClick={() => void answer(invitation.bookingId, false)}
                      >
                        婉拒
                      </Button>
                    </div>
                  </motion.article>
                ))
              ))}
            {tab.value === "organizing" &&
              (calendar.organizing.length === 0 ? (
                <Empty
                  text="還沒有你發起的會議。"
                  action={{ label: "找人約時間", onClick: onCompose }}
                />
              ) : (
                calendar.organizing.map((booking, index) => {
                  const accepted = booking.participants.filter(
                    (p) => p.response === "ACCEPTED",
                  ).length;
                  return (
                    <motion.button
                      type="button"
                      key={booking.bookingId}
                      initial={reduced ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: reduced ? 0 : index * 0.04 }}
                      onClick={() => onOpen({ kind: "organizing", booking })}
                      className="rounded-2xl bg-card p-4 text-left shadow-soft transition-transform hover:-translate-y-0.5"
                    >
                      <CategoryTag category={booking.category} />
                      <div className="mt-0.5 flex items-start justify-between gap-2">
                        <h3 className="text-[16px] font-semibold">{booking.purpose}</h3>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                            booking.status === "CONFIRMED"
                              ? "bg-success-soft text-success"
                              : "bg-warning-soft text-warning",
                          )}
                        >
                          {booking.status === "CONFIRMED"
                            ? `已成立 · ${accepted}/${booking.participants.length}`
                            : "等待回覆"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">
                        {rangeLabel(booking.startsAt, booking.endsAt, false)}
                      </p>
                      <span className="mt-2 flex -space-x-1.5">
                        {booking.participants.slice(0, 8).map((person) => (
                          <MemberAvatar
                            key={person.id}
                            memberId={person.id}
                            name={person.name}
                            hasPhoto={person.hasPhoto}
                            className={cn(
                              "size-6 text-[10px] ring-2 ring-card",
                              person.response !== "ACCEPTED" && "opacity-45",
                            )}
                          />
                        ))}
                      </span>
                    </motion.button>
                  );
                })
              ))}
            {tab.value === "activity" && (
              <>
                {notifications && notifications.unreadCount > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-self-end"
                    onClick={async () => {
                      await markAllNotificationsReadFn();
                      setNotifications(await getBookingNotificationsFn());
                    }}
                  >
                    <CheckCheck />
                    全部標為已讀
                  </Button>
                )}
                {!notifications ? (
                  <p className="py-6 text-center text-[13px] text-muted-foreground">讀取中…</p>
                ) : notifications.notifications.length === 0 ? (
                  <Empty text="還沒有通知。" />
                ) : (
                  notifications.notifications.map((item) => {
                    const subject = item.booking?.purpose ?? item.reminder?.title ?? "";
                    const category = item.booking?.category ?? item.reminder?.category;
                    const when = item.booking?.startsAt ?? item.reminder?.occurrenceAt;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={async () => {
                          if (!item.readAt) {
                            await markBookingNotificationReadFn({ data: { id: item.id } });
                            setNotifications(await getBookingNotificationsFn());
                          }
                          const invitation = calendar.invitations.find(
                            (entry) => entry.bookingId === item.booking?.id,
                          );
                          const own = calendar.organizing.find(
                            (entry) => entry.bookingId === item.booking?.id,
                          );
                          if (invitation) onOpen({ kind: "invitation", invitation });
                          else if (own) onOpen({ kind: "organizing", booking: own });
                        }}
                        className="flex items-start gap-3 rounded-2xl bg-card p-3.5 text-left shadow-soft"
                      >
                        <span
                          className={cn(
                            "mt-1.5 size-2 shrink-0 rounded-full",
                            item.readAt ? "bg-transparent" : "bg-primary",
                          )}
                          aria-label={item.readAt ? undefined : "未讀"}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2.5 text-[12px] text-muted-foreground">
                            {category && (
                              <CategoryTag category={category} className="text-foreground" />
                            )}
                            {kinds[item.kind] ?? item.kind}
                            {item.actor ? ` · ${item.actor}` : ""}
                          </span>
                          <span className="block truncate text-[14px] font-medium">{subject}</span>
                          {when && (
                            <span className="block text-[12px] text-muted-foreground">
                              {new Date(when).toLocaleString("zh-TW", {
                                month: "numeric",
                                day: "numeric",
                                weekday: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(item.createdAt).toLocaleDateString("zh-TW", {
                            month: "numeric",
                            day: "numeric",
                          })}
                        </span>
                      </button>
                    );
                  })
                )}
              </>
            )}
            {tab.value === "history" &&
              (!history ? (
                <p className="py-6 text-center text-[13px] text-muted-foreground">讀取中…</p>
              ) : history.length === 0 ? (
                <Empty text="還沒有預約紀錄。" />
              ) : (
                history.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center gap-3 rounded-2xl bg-card p-3.5 shadow-soft"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">
                        {entry.purpose}
                      </span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {entry.otherMember} ·{" "}
                        {new Date(entry.startsAt).toLocaleDateString("zh-TW", {
                          month: "numeric",
                          day: "numeric",
                        })}
                      </span>
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                      {historyNames[entry.status] ?? entry.status}
                    </span>
                  </div>
                ))
              ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
