import { CalendarPlus, ChevronRight, Inbox, Loader2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CategoryTag } from "./category-tag";
import { cn } from "@/lib/utils";
import { rangeLabel } from "@/features/booking/lib/calendar-view";
import { acceptBookingFn, declineBookingFn } from "@/features/booking/server/booking.functions";
import { getBookingHistory } from "@/features/booking/server/calendar.functions";
import type { ActionResult, Calendar } from "@/features/booking/hooks/use-calendar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { Segmented } from "@/features/workspace/components/segmented";
import type { Detail } from "./event-details";
import type { Subject, SubjectRecord } from "@/features/booking/lib/calendar-subject";
import { useWorkspaceBadgeCounts } from "@/features/workspace/hooks/use-workspace-badges";
import { ActivityFeed, closedNames } from "./activity-feed";

type Tab = "invitations" | "organizing" | "activity" | "history";
type History = Awaited<ReturnType<typeof getBookingHistory>>;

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
  opening,
  onOpen,
  onOpenSubject,
  onCompose,
}: {
  calendar: Calendar;
  run: (action: () => Promise<ActionResult>, success: string) => Promise<boolean>;
  /** The list item whose detail is loading. */
  opening: string | null;
  onOpen: (detail: Detail) => void;
  onOpenSubject: (key: string, subject: Subject, record: SubjectRecord) => void;
  onCompose: () => void;
}) {
  const reduced = useReducedMotion();
  const order: Tab[] = ["invitations", "organizing", "activity", "history"];
  const [tab, setTab] = useState<{ value: Tab; direction: number }>({
    value: calendar.invitations.length ? "invitations" : "organizing",
    direction: 1,
  });
  const [history, setHistory] = useState<{ for: Calendar; rows: History } | null>(null);
  const [busy, setBusy] = useState("");
  // The feed's own count once it is open (it changes as items are read).
  const [unreadSeen, setUnreadSeen] = useState<{ for: Calendar; count: number } | null>(null);
  const onUnread = useCallback(
    (count: number) => setUnreadSeen({ for: calendar, count }),
    [calendar],
  );

  // Reloaded with the calendar, so an answer given in a detail shows here too.
  useEffect(() => {
    if (tab.value !== "history" || history?.for === calendar) return;
    let live = true;
    void getBookingHistory()
      .then((rows) => live && setHistory({ for: calendar, rows }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [tab.value, history, calendar]);

  const answer = async (bookingId: string, accept: boolean) => {
    setBusy(bookingId);
    await run(
      () => (accept ? acceptBookingFn : declineBookingFn)({ data: { bookingId } }),
      accept ? "已接受邀請" : "已婉拒邀請",
    );
    setBusy("");
  };

  // The feed's own count while open, else the workspace badge poll (fresher than the load).
  const polled = useWorkspaceBadgeCounts()?.unread;
  const unread = unreadSeen?.for === calendar ? unreadSeen.count : (polled ?? calendar.unreadCount);
  return (
    // Same side gutter as the page header (16px on phones, 24px with the wide frame's 20px).
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 lg:px-1">
      <div className="flex items-center">
        <Segmented
          variant="plain"
          label="預約分類"
          tour="booking-tabs"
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
              <ActivityFeed
                version={calendar}
                opening={opening}
                onUnread={onUnread}
                onOpenSubject={onOpenSubject}
              />
            )}
            {tab.value === "history" &&
              (!history ? (
                <p className="py-6 text-center text-[13px] text-muted-foreground">讀取中…</p>
              ) : history.rows.length === 0 ? (
                <Empty text="還沒有預約紀錄。結束、取消或婉拒的會議會留在這裡。" />
              ) : (
                history.rows.map((entry) => {
                  const key = `history:${entry.id}`;
                  const status = closedNames[entry.status] ?? entry.status;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={opening === key}
                      onClick={() =>
                        onOpenSubject(
                          key,
                          { bookingId: entry.id, startsAt: entry.startsAt, endsAt: entry.endsAt },
                          {
                            title: entry.purpose,
                            category: entry.category,
                            startsAt: entry.startsAt,
                            endsAt: entry.endsAt,
                            allDay: false,
                            location: entry.location,
                            people: entry.otherMember,
                            status,
                          },
                        )
                      }
                      className="flex items-center gap-3 rounded-2xl bg-card p-3.5 text-left shadow-soft transition-transform active:scale-[0.99] motion-reduce:transition-none"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-[12px] text-muted-foreground">
                          <CategoryTag category={entry.category} className="text-foreground" />
                        </span>
                        <span className="block truncate text-[14px] font-medium">
                          {entry.purpose}
                        </span>
                        <span className="block truncate text-[12px] text-muted-foreground tabular-nums">
                          {entry.otherMember} · {rangeLabel(entry.startsAt, entry.endsAt, false)}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        {status}
                      </span>
                      {opening === key ? (
                        <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                      ) : (
                        <ChevronRight
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                      )}
                    </button>
                  );
                })
              ))}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
