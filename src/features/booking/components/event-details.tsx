import {
  Bell,
  CalendarDays,
  ExternalLink,
  MapPin,
  NotebookText,
  Repeat,
  UserPlus,
  Users,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { bookingCategory, progressIsPublic } from "@/features/booking/lib/booking-categories";
import { alertLabel, rangeLabel, recurrenceLabel } from "@/features/booking/lib/calendar-view";
import {
  acceptBookingFn,
  cancelBookingFn,
  declineBookingFn,
  withdrawBookingFn,
} from "@/features/booking/server/booking.functions";
import type { ActionResult, Calendar, CalendarEvent } from "@/features/booking/hooks/use-calendar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { CategoryTag } from "./category-tag";
import { InfoTip } from "./info-tip";
import type { getPeopleCalendarsFn } from "@/features/booking/server/calendar.functions";
import { useConfirm } from "@/features/workspace/components/confirm";
import type { SubjectRecord } from "@/features/booking/lib/calendar-subject";
import { EventDeletion } from "./event-deletion";

type PublicEvent = Awaited<ReturnType<typeof getPeopleCalendarsFn>>[number]["events"][number];
type Participant = Calendar["events"][number] extends { booking: infer B }
  ? B extends { participants: infer P }
    ? P extends (infer Item)[]
      ? Item
      : never
    : never
  : never;

export type Detail =
  | { kind: "event"; event: CalendarEvent }
  | { kind: "invitation"; invitation: Calendar["invitations"][number] }
  | { kind: "organizing"; booking: Calendar["organizing"][number] }
  /** Someone else's progress report, read-only. */
  | { kind: "public"; event: PublicEvent; meeting: NonNullable<PublicEvent["meeting"]> }
  /** Something no longer on the calendar (cancelled, deleted): what it was, read-only. */
  | { kind: "record"; record: SubjectRecord };

const responses: Record<string, { label: string; className: string }> = {
  ACCEPTED: { label: "已接受", className: "bg-success-soft text-success" },
  PENDING: { label: "待回覆", className: "bg-warning-soft text-warning" },
  DECLINED: { label: "婉拒", className: "bg-muted text-muted-foreground" },
  EXPIRED: { label: "未回覆", className: "bg-muted text-muted-foreground" },
};

function Line({ icon: Icon, children }: { icon: typeof Bell; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2.5 text-[14px]">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function People({ organizer, participants }: { organizer: string; participants: Participant[] }) {
  const reduced = useReducedMotion();
  return (
    <Line icon={Users}>
      <p className="text-[12px] text-muted-foreground">發起人：{organizer}</p>
      <ul className="mt-2 grid gap-1.5">
        {participants.map((person, index) => (
          <motion.li
            key={person.id}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduced ? 0 : index * 0.04 }}
            className="flex items-center gap-2.5"
          >
            <MemberAvatar
              memberId={person.id}
              name={person.name}
              hasPhoto={person.hasPhoto}
              className="size-7 text-[11px]"
            />
            <span className="min-w-0 flex-1 truncate">{person.name}</span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                responses[person.response]?.className,
              )}
            >
              {responses[person.response]?.label ?? person.response}
            </span>
          </motion.li>
        ))}
      </ul>
    </Line>
  );
}

/** Who is still in (or invited to) a meeting, by name. */
const namesOf = (people: Participant[]) =>
  people
    .filter((person) => person.response === "ACCEPTED" || person.response === "PENDING")
    .map((person) => person.name)
    .join("、");

const cancelMessage = (people: Participant[]) =>
  `${namesOf(people) || "參加者"}會收到取消通知，大家行事曆上的這場會議會移除；會議留在「紀錄」。`;

const mapLink = (place: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;

/** One event, invitation or meeting I organize: what, when, who, and what I can do. */
export function EventDetails({
  detail,
  run,
  onEdit,
  onInvite,
  onClose,
}: {
  detail: Detail;
  run: (action: () => Promise<ActionResult>, success: string) => Promise<boolean>;
  onEdit: (event: CalendarEvent) => void;
  onInvite: (bookingId: string, existing: string[]) => void;
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const act = async (action: () => Promise<ActionResult>, success: string) => {
    setBusy(true);
    const ok = await run(action, success);
    setBusy(false);
    if (ok) onClose();
  };

  const view =
    detail.kind === "event"
      ? {
          title: detail.event.title,
          startsAt: detail.event.startsAt,
          endsAt: detail.event.endsAt,
          allDay: detail.event.allDay,
          location: detail.event.location,
          url: detail.event.url,
          notes: detail.event.notes,
          booking: detail.event.booking,
        }
      : detail.kind === "invitation"
        ? {
            title: detail.invitation.purpose,
            startsAt: detail.invitation.startsAt,
            endsAt: detail.invitation.endsAt,
            allDay: false,
            location: detail.invitation.location,
            url: detail.invitation.url,
            notes: detail.invitation.notes,
            booking: null,
          }
        : detail.kind === "record"
          ? {
              title: detail.record.title,
              startsAt: detail.record.startsAt,
              endsAt: detail.record.endsAt,
              allDay: detail.record.allDay,
              location: detail.record.location ?? null,
              url: null,
              notes: null,
              booking: null,
            }
          : detail.kind === "public"
            ? {
                title: detail.meeting.purpose,
                startsAt: detail.event.startsAt,
                endsAt: detail.event.endsAt,
                allDay: false,
                location: detail.event.location,
                url: null,
                notes: null,
                booking: null,
              }
            : {
                title: detail.booking.purpose,
                startsAt: detail.booking.startsAt,
                endsAt: detail.booking.endsAt,
                allDay: false,
                location: detail.booking.location,
                url: detail.booking.url,
                notes: detail.booking.notes,
                booking: null,
              };
  const event = detail.kind === "event" ? detail.event : null;
  // A meeting that has happened is only a record; personal events stay editable.
  const [openedAt] = useState(() => Date.now());
  const ended = new Date(view.endsAt).getTime() <= openedAt;
  const category =
    detail.kind === "event"
      ? detail.event.booking?.category
      : detail.kind === "invitation"
        ? detail.invitation.category
        : detail.kind === "public"
          ? detail.meeting.category
          : detail.kind === "record"
            ? detail.record.category
            : detail.booking.category;

  return (
    <div className="grid gap-4 pt-1">
      <div>
        {category && (
          <p className="mb-0.5 flex min-h-7 items-center gap-0.5">
            <CategoryTag category={category} className="text-[13px]" />
            {category === "PROGRESS" && (
              <InfoTip label={`${bookingCategory[category].label}說明`}>{progressIsPublic}</InfoTip>
            )}
          </p>
        )}
        <h2 className="text-[22px] leading-snug font-semibold text-balance">{view.title}</h2>
        <p className="mt-1 text-[14px] text-muted-foreground">
          {rangeLabel(view.startsAt, view.endsAt, view.allDay)}
        </p>
        {detail.kind === "record" && (
          <p className="mt-2 inline-flex rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium text-muted-foreground">
            {detail.record.status}
          </p>
        )}
        {detail.kind === "public" && detail.event.pending && (
          <p className="mt-2 inline-flex rounded-full bg-warning-soft px-2.5 py-1 text-[12px] font-medium text-warning">
            待回覆，時間還沒確定
          </p>
        )}
        {detail.kind === "invitation" && (
          <p className="mt-2 inline-flex rounded-full bg-warning-soft px-2.5 py-1 text-[12px] font-medium text-warning">
            {detail.invitation.from} 邀請你 · 請在{" "}
            {new Date(detail.invitation.expiresAt).toLocaleString("zh-TW", {
              month: "numeric",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23",
            })}{" "}
            前回覆
          </p>
        )}
      </div>

      <div className="divide-y divide-border/60 rounded-2xl bg-muted/45 px-3.5 empty:hidden">
        {event?.recurrence && <Line icon={Repeat}>{recurrenceLabel(event.recurrence)}</Line>}
        {view.location && (
          <Line icon={MapPin}>
            <a
              href={mapLink(view.location)}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-border underline-offset-4 hover:decoration-foreground"
            >
              {view.location}
            </a>
          </Line>
        )}
        {view.url && (
          <Line icon={ExternalLink}>
            <a
              href={view.url}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-primary underline-offset-4 hover:underline"
            >
              {view.url}
            </a>
          </Line>
        )}
        {view.booking && (
          <People organizer={view.booking.organizer} participants={view.booking.participants} />
        )}
        {detail.kind === "invitation" && (
          <People
            organizer={detail.invitation.from}
            participants={detail.invitation.participants}
          />
        )}
        {detail.kind === "record" && detail.record.people && (
          <Line icon={Users}>{detail.record.people}</Line>
        )}
        {detail.kind === "public" && (
          <Line icon={Users}>
            <p className="text-[12px] text-muted-foreground">發起人：{detail.meeting.organizer}</p>
            <p className="mt-0.5">{detail.meeting.people.join("、")}</p>
          </Line>
        )}
        {detail.kind === "organizing" && (
          <People organizer="你" participants={detail.booking.participants} />
        )}
        {event && event.alerts.length > 0 && (
          <Line icon={Bell}>
            {event.alerts.map((minutes) => alertLabel(minutes, event.allDay)).join("、")}
          </Line>
        )}
        {view.notes && (
          <Line icon={NotebookText}>
            <p className="whitespace-pre-wrap">{view.notes}</p>
          </Line>
        )}
        {event && !event.booking && (
          <Line icon={CalendarDays}>
            {event.showAs === "FREE" ? "顯示為空閒（不擋預約）" : "顯示為忙碌"}
          </Line>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {detail.kind === "invitation" && (
          <>
            <Button
              disabled={busy}
              onClick={() =>
                void act(
                  () => acceptBookingFn({ data: { bookingId: detail.invitation.bookingId } }),
                  "已接受邀請",
                )
              }
            >
              接受
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void act(
                  () => declineBookingFn({ data: { bookingId: detail.invitation.bookingId } }),
                  "已婉拒邀請",
                )
              }
            >
              婉拒
            </Button>
          </>
        )}
        {detail.kind === "organizing" && (
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                onInvite(
                  detail.booking.bookingId,
                  detail.booking.participants.map((p) => p.id),
                )
              }
            >
              <UserPlus />
              邀請更多人
            </Button>
            {detail.booking.status === "PENDING" && (
              <Button
                variant="ghost"
                disabled={busy}
                className="text-destructive"
                onClick={async () => {
                  if (
                    await confirm(
                      `${namesOf(detail.booking.participants) || "受邀者"}會收到撤回通知，這個邀請移到「紀錄」。`,
                      {
                        title: "撤回這個邀請？",
                        confirmLabel: "撤回",
                        destructive: true,
                      },
                    )
                  )
                    void act(
                      () => withdrawBookingFn({ data: { bookingId: detail.booking.bookingId } }),
                      "已撤回邀請",
                    );
                }}
              >
                撤回邀請
              </Button>
            )}
            {detail.booking.status === "CONFIRMED" && (
              <Button
                variant="ghost"
                disabled={busy}
                className="text-destructive"
                onClick={async () => {
                  if (
                    await confirm(cancelMessage(detail.booking.participants), {
                      title: "取消這個會議？",
                      confirmLabel: "取消會議",
                      destructive: true,
                    })
                  )
                    void act(
                      () => cancelBookingFn({ data: { bookingId: detail.booking.bookingId } }),
                      "已取消會議",
                    );
                }}
              >
                取消會議
              </Button>
            )}
          </>
        )}
        {event && (
          <>
            {(!event.booking || !ended) && (
              <Button variant="outline" disabled={busy} onClick={() => onEdit(event)}>
                {event.booking ? "設定提醒" : "編輯"}
              </Button>
            )}
            {event.booking && ended && (
              <p className="text-[13px] text-muted-foreground">這場會議已經結束。</p>
            )}
            {event.booking?.isOrganizer && !ended && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  onInvite(
                    event.booking!.id,
                    event.booking!.participants.map((p) => p.id),
                  )
                }
              >
                <UserPlus />
                邀請更多人
              </Button>
            )}
            {event.booking && !ended && (
              <Button
                variant="ghost"
                disabled={busy}
                className="text-destructive"
                onClick={async () => {
                  const organizer = event.booking!.isOrganizer;
                  if (
                    await confirm(
                      organizer
                        ? cancelMessage(event.booking!.participants)
                        : `${event.booking!.organizer}會收到你退出的通知，其他人的會議照常；若你是最後一位參加者，會議會取消。`,
                      {
                        title: organizer ? "取消這個會議？" : "退出這個會議？",
                        confirmLabel: organizer ? "取消會議" : "退出",
                        destructive: true,
                      },
                    )
                  )
                    void act(
                      () => cancelBookingFn({ data: { bookingId: event.booking!.id } }),
                      organizer ? "已取消會議" : "已退出會議",
                    );
                }}
              >
                {event.booking.isOrganizer ? "取消會議" : "退出會議"}
              </Button>
            )}
            {!event.booking && (
              <>
                {event.recurrence && (
                  <EventDeletion
                    event={event}
                    scope="occurrence"
                    label="刪除此活動"
                    run={run}
                    onDeleted={onClose}
                  />
                )}
                <EventDeletion
                  event={event}
                  scope="all"
                  label={event.recurrence ? "刪除所有重複" : "刪除"}
                  run={run}
                  onDeleted={onClose}
                />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
