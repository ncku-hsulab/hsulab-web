import { CalendarPlus, ChevronRight, Inbox } from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@ncku-hsulab/ui/button";
import { Row, RowButton, Section } from "@ncku-hsulab/ui/list";
import { DataState, EmptyState } from "@ncku-hsulab/ui/page-layout";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { StatusText } from "@ncku-hsulab/ui/status-text";
import { CategoryTag } from "./category-tag";
import { cn } from "@/lib/utils";
import { rangeLabel } from "@/features/booking/lib/calendar-view";
import { acceptBookingFn, declineBookingFn } from "@/features/booking/server/booking.functions";
import { getBookingHistory } from "@/features/booking/server/calendar.functions";
import type { ActionResult, Calendar } from "@/features/booking/hooks/use-calendar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import type { Detail } from "./event-details";
import type { Subject, SubjectRecord } from "@/features/booking/lib/calendar-subject";
import { useWorkspaceBadgeCounts } from "@/features/workspace/hooks/use-workspace-badges";
import { ActivityFeed, closedNames } from "./activity-feed";

type Tab = "invitations" | "organizing" | "activity" | "history";
type History = Awaited<ReturnType<typeof getBookingHistory>>;

/** A quiet empty state; where there is a next step, it offers it. */
function Empty({ text, onCompose }: { text: string; onCompose?: () => void }) {
  return (
    <EmptyState
      icon={<Inbox />}
      title={text}
      action={
        onCompose && (
          <Button size="sm" onClick={onCompose}>
            <CalendarPlus />
            找人約時間
          </Button>
        )
      }
    />
  );
}

/** Up to `max` faces, the ones still to answer dimmed. */
function Faces({
  people,
  max,
  dim = false,
}: {
  people: { id: string; name: string; hasPhoto: boolean; response?: string | null }[];
  max: number;
  /** Dim the ones who have not accepted. */
  dim?: boolean;
}) {
  return (
    <span className="mt-1.5 flex -space-x-1.5">
      {people.slice(0, max).map((person) => (
        <MemberAvatar
          key={person.id}
          memberId={person.id}
          name={person.name}
          hasPhoto={person.hasPhoto}
          className={cn(
            "size-6 text-[10px] ring-2 ring-card",
            dim && person.response !== "ACCEPTED" && "opacity-45",
          )}
        />
      ))}
    </span>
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
  const [historyFailed, setHistoryFailed] = useState<{ for: Calendar; attempt: number } | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);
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
      .catch(() => live && setHistoryFailed({ for: calendar, attempt }));
    return () => {
      live = false;
    };
  }, [tab.value, history, calendar, attempt]);
  const historyError = historyFailed?.for === calendar && historyFailed.attempt === attempt;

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
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div data-tour="booking-tabs" className="px-4 sm:px-6 lg:max-w-xl lg:px-1">
        <Segmented
          kind="tabs"
          stretch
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
      <div className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 sm:px-6 lg:px-1">
        <AnimatePresence mode="popLayout" initial={false} custom={tab.direction}>
          <m.div
            key={tab.value}
            custom={tab.direction}
            initial={reduced ? false : { opacity: 0, x: tab.direction * 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -tab.direction * 32 }}
            transition={{ type: "spring", stiffness: 420, damping: 40 }}
            className="pb-6"
          >
            {tab.value === "invitations" &&
              (calendar.invitations.length === 0 ? (
                <Empty text="沒有待回覆的邀請" onCompose={onCompose} />
              ) : (
                <Section label="待回覆的邀請">
                  {calendar.invitations.map((invitation, index) => (
                    <m.li
                      key={invitation.bookingId}
                      initial={reduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: reduced ? 0 : Math.min(index, 8) * 0.035 }}
                      className="pl-4"
                    >
                      <div className="pr-4 [li+li_&]:border-t [li+li_&]:border-border/80">
                        <button
                          type="button"
                          onClick={() => onOpen({ kind: "invitation", invitation })}
                          className="flex w-full items-center gap-3 pt-3 text-left"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-2.5 text-[13px] text-muted-foreground">
                              <CategoryTag
                                category={invitation.category}
                                className="text-foreground"
                              />
                              {invitation.from} 邀請你
                            </span>
                            <span className="mt-0.5 block text-[16px] font-semibold">
                              {invitation.purpose}
                            </span>
                            <span className="mt-0.5 block text-[13px] text-muted-foreground tabular-nums">
                              {rangeLabel(invitation.startsAt, invitation.endsAt, false)}
                              {invitation.location ? ` · ${invitation.location}` : ""}
                            </span>
                            {invitation.participants.length > 1 && (
                              <Faces people={invitation.participants} max={6} />
                            )}
                          </span>
                          <ChevronRight
                            className="size-4 shrink-0 text-muted-foreground/70"
                            aria-hidden
                          />
                        </button>
                        <div className="flex justify-end gap-1 pb-1.5">
                          <RowButton
                            destructive
                            disabled={busy === invitation.bookingId}
                            label={`婉拒「${invitation.purpose}」`}
                            onClick={() => void answer(invitation.bookingId, false)}
                          >
                            婉拒
                          </RowButton>
                          <RowButton
                            busy={busy === invitation.bookingId}
                            label={`接受「${invitation.purpose}」`}
                            onClick={() => void answer(invitation.bookingId, true)}
                          >
                            接受
                          </RowButton>
                        </div>
                      </div>
                    </m.li>
                  ))}
                </Section>
              ))}
            {tab.value === "organizing" &&
              (calendar.organizing.length === 0 ? (
                <Empty text="還沒有你發起的會議" onCompose={onCompose} />
              ) : (
                <Section label="我發起的會議">
                  {calendar.organizing.map((booking, index) => {
                    const accepted = booking.participants.filter(
                      (p) => p.response === "ACCEPTED",
                    ).length;
                    const confirmed = booking.status === "CONFIRMED";
                    return (
                      <Row
                        key={booking.bookingId}
                        appear
                        index={index}
                        label={booking.purpose}
                        badges={<CategoryTag category={booking.category} />}
                        detail={
                          <>
                            <span className="tabular-nums">
                              {rangeLabel(booking.startsAt, booking.endsAt, false)}
                            </span>
                            <Faces people={booking.participants} max={8} dim />
                          </>
                        }
                        value={
                          <StatusText
                            tone={confirmed ? "good" : "pending"}
                            label={
                              confirmed
                                ? `已成立 · ${accepted}/${booking.participants.length}`
                                : "等待回覆"
                            }
                          />
                        }
                        stack={false}
                        chevron
                        onClick={() => onOpen({ kind: "organizing", booking })}
                      />
                    );
                  })}
                </Section>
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
              (!history && historyError ? (
                <DataState
                  status="error"
                  message="無法載入預約紀錄。"
                  onRetry={() => setAttempt((n) => n + 1)}
                />
              ) : !history ? (
                <DataState status="loading" rows={4} onRetry={() => undefined} />
              ) : history.rows.length === 0 ? (
                <EmptyState
                  icon={<Inbox />}
                  title="還沒有預約紀錄"
                  info="結束、取消或婉拒的會議會留在這裡。"
                />
              ) : (
                <Section label="預約紀錄">
                  {history.rows.map((entry, index) => {
                    const key = `history:${entry.id}`;
                    const status = closedNames[entry.status] ?? entry.status;
                    return (
                      <Row
                        key={entry.id}
                        appear
                        index={index}
                        label={entry.purpose}
                        badges={<CategoryTag category={entry.category} />}
                        detail={
                          <span className="tabular-nums">
                            {entry.otherMember} · {rangeLabel(entry.startsAt, entry.endsAt, false)}
                          </span>
                        }
                        value={<StatusText tone="quiet" label={status} />}
                        stack={false}
                        busy={opening === key}
                        chevron={opening !== key}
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
                      />
                    );
                  })}
                </Section>
              ))}
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
