import { CalendarClock, Check, Inbox, Mail, MailX, Send, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/features/workspace/components/page-layout";
import {
  formatDate,
  statusNames,
  type WorkspaceCalendarState,
} from "@/features/booking/hooks/use-calendar";

export function ListCard({
  children,
  className,
  motionProps,
}: {
  children: ReactNode;
  className?: string;
  motionProps: ReturnType<typeof listMotion>;
}) {
  return (
    <motion.li
      {...motionProps}
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-soft sm:flex-row sm:items-center",
        className,
      )}
    >
      {children}
    </motion.li>
  );
}

export function listMotion(index: number, reduced: boolean) {
  return {
    initial: reduced ? false : ({ opacity: 0, y: 6 } as const),
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.2, delay: reduced ? 0 : Math.min(index, 8) * 0.03 },
  };
}

export function BookingLists({ state }: { state: WorkspaceCalendarState }) {
  const { calendar, tab, busy, actions } = state;
  const reduced = useReducedMotion();
  if (!calendar) return null;

  if (tab === "incoming" || tab === "outgoing") {
    const bookings = tab === "incoming" ? calendar.incoming : calendar.outgoing;
    if (!bookings.length)
      return (
        <EmptyState
          icon={tab === "incoming" ? <Inbox /> : <Send />}
          title={tab === "incoming" ? "目前沒有待回覆的預約" : "目前沒有等待回覆的請求"}
          description={
            tab === "incoming"
              ? "有人預約你時會出現在這裡。"
              : "從左側選擇成員，即可預約對方的時間。"
          }
        />
      );
    return (
      <ul className="grid gap-3" aria-label={tab === "incoming" ? "收到的預約" : "我送出的預約"}>
        {bookings.map((booking, index) => (
          <ListCard key={booking.id} motionProps={listMotion(index, Boolean(reduced))}>
            <div className="min-w-0 flex-1">
              <strong className="block font-medium text-pretty">{booking.purpose}</strong>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {"from" in booking ? `來自 ${booking.from}` : `等待 ${booking.to} 回覆`}
                {booking.location ? ` · ${booking.location}` : ""}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-[13px] tabular-nums">
                <CalendarClock className="size-3.5 text-muted-foreground" />
                {formatDate(booking.startsAt)} — {formatDate(booking.endsAt)}
              </p>
              <small className="mt-1 block text-xs text-warning">
                回覆期限：{formatDate(booking.expiresAt)}
              </small>
            </div>
            <div className="flex gap-2 sm:shrink-0">
              {tab === "incoming" ? (
                <>
                  <Button
                    variant="outline"
                    className="flex-1 sm:flex-none"
                    disabled={busy}
                    onClick={() => void actions.decline(booking.id)}
                  >
                    <X />
                    婉拒
                  </Button>
                  <Button
                    className="flex-1 sm:flex-none"
                    disabled={busy}
                    onClick={() => void actions.accept(booking.id)}
                  >
                    <Check />
                    接受
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  className="w-full sm:w-auto"
                  disabled={busy}
                  onClick={() => void actions.withdraw(booking.id)}
                >
                  撤回請求
                </Button>
              )}
            </div>
          </ListCard>
        ))}
      </ul>
    );
  }

  if (tab === "history")
    return (
      <section>
        <p className="mb-3 text-[13px] text-muted-foreground">最近 20 筆已完成或終止的預約。</p>
        {calendar.history.length === 0 ? (
          <EmptyState icon={<CalendarClock />} title="尚無預約紀錄" />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-soft">
            {calendar.history.map((booking) => (
              <li key={booking.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <strong className="block truncate text-sm font-medium">{booking.purpose}</strong>
                  <p className="truncate text-xs text-muted-foreground">
                    與 {booking.otherMember} · {formatDate(booking.startsAt)}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {statusNames[booking.status] ?? booking.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );

  return (
    <section aria-label="預約通知">
      <output className="mb-3 block text-[13px] text-muted-foreground">
        {calendar.unreadCount} 則未讀 · 標為已讀不會接受或取消預約。
      </output>
      {calendar.notifications.length === 0 ? (
        <EmptyState icon={<Mail />} title="尚無預約動態" />
      ) : (
        <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-soft">
          {calendar.notifications.map((notification) => {
            const booking = notification.booking;
            return (
              <li key={notification.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm font-medium">
                    {statusNames[notification.kind] ?? notification.kind}
                  </strong>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                    {notification.readAt ? "已讀" : "未讀"}
                  </span>
                  <small className="flex items-center gap-1 text-xs text-muted-foreground">
                    {notification.delivery === "sent" ? (
                      <Mail className="size-3.5" />
                    ) : (
                      <MailX className="size-3.5" />
                    )}
                    {notification.delivery === "sent" ? "Email 已送出" : "Email 尚未寄送"}
                  </small>
                </div>
                <p className="mt-1 text-sm break-words">
                  {booking.purpose} · 與 {booking.otherMember}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  通知時間：{formatDate(notification.createdAt)}
                </p>
                <details className="mt-2">
                  <summary className="min-h-11 cursor-pointer py-3 text-sm text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    前往處理／查看最新紀錄
                  </summary>
                  <div className="grid gap-2 text-[13px]">
                    <p>目前狀態：{statusNames[booking.status] ?? booking.status}</p>
                    <p className="tabular-nums">
                      {formatDate(booking.startsAt)} — {formatDate(booking.endsAt)}
                    </p>
                    {booking.location && <p className="break-words">地點：{booking.location}</p>}
                    {booking.status === "PENDING" ? (
                      <>
                        <p>回覆期限：{formatDate(booking.expiresAt)}</p>
                        <div className="flex flex-wrap gap-2">
                          {booking.incoming ? (
                            <>
                              <Button
                                className="min-h-11"
                                disabled={busy}
                                onClick={() => void actions.accept(booking.id)}
                              >
                                接受預約
                              </Button>
                              <Button
                                className="min-h-11"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void actions.decline(booking.id)}
                              >
                                婉拒預約
                              </Button>
                            </>
                          ) : (
                            <Button
                              className="min-h-11"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void actions.withdraw(booking.id)}
                            >
                              撤回請求
                            </Button>
                          )}
                        </div>
                      </>
                    ) : booking.status === "CONFIRMED" ? (
                      <Button
                        className="min-h-11 w-fit"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          state.setEditor({
                            id: booking.id,
                            bookingId: booking.id,
                            title: null,
                            startsAt: booking.startsAt,
                            endsAt: booking.endsAt,
                            purpose: booking.purpose,
                            location: booking.location,
                            otherMember: booking.otherMember,
                          })
                        }
                      >
                        檢視確認行程／下載 ICS
                      </Button>
                    ) : (
                      <p className="text-muted-foreground">這筆預約已結束或終止，保留最新紀錄。</p>
                    )}
                  </div>
                </details>
                {!notification.readAt && (
                  <Button
                    className="mt-2 min-h-11"
                    variant="outline"
                    disabled={busy}
                    aria-label={`將「${booking.purpose}」通知標為已讀`}
                    onClick={() => void actions.readNotification(notification.id)}
                  >
                    標為已讀
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {calendar.nextCursor && (
        <Button
          className="mt-3 min-h-11"
          variant="outline"
          disabled={busy}
          onClick={() => void actions.moreNotifications()}
        >
          載入較早通知
        </Button>
      )}
    </section>
  );
}
