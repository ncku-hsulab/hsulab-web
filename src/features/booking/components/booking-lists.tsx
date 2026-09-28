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

  return calendar.notifications.length === 0 ? (
    <EmptyState icon={<Mail />} title="尚無預約動態" />
  ) : (
    <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-soft">
      {calendar.notifications.map((notification) => (
        <li key={notification.id} className="flex items-center gap-3 px-4 py-3">
          <span className="size-2 shrink-0 rounded-full bg-primary/60" aria-hidden />
          <div className="min-w-0 flex-1">
            <strong className="block text-sm font-medium">
              {statusNames[notification.kind] ?? notification.kind}
            </strong>
            <p className="text-xs text-muted-foreground">{formatDate(notification.createdAt)}</p>
          </div>
          <small className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            {notification.delivery === "sent" ? (
              <>
                <Mail className="size-3.5" />
                Email 已送出
              </>
            ) : (
              <>
                <MailX className="size-3.5" />
                Email 尚未寄送
              </>
            )}
          </small>
        </li>
      ))}
    </ol>
  );
}
