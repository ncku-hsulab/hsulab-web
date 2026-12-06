import {
  Bell,
  ChevronRight,
  ExternalLink,
  MapPin,
  Pencil,
  UserPlus,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@ncku-hsulab/ui/button";
import { cn } from "@/lib/utils";
import { bookingCategory, progressIsPublic } from "@/features/booking/lib/booking-categories";
import { alertLabel, recurrenceLabel, whenLines } from "@/features/booking/lib/calendar-view";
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
import { PanelFooter } from "./panel";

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

/** An inset group, like a phone settings list: rows separated by hairlines, no border. */
function Group({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <section>
      {label && (
        <h3 className="mb-1.5 px-1 text-[13px] font-medium text-muted-foreground">{label}</h3>
      )}
      <div className="divide-y divide-border/60 overflow-hidden rounded-2xl bg-muted/45">
        {children}
      </div>
    </section>
  );
}

function Row({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-start gap-3 px-3.5 py-3 text-[15px]">
      <Icon className="mt-0.5 size-[18px] shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A setting-like line: what it is on the left, its value on the right. */
function Value({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 px-3.5 py-2.5 text-[15px]">
      <span className="shrink-0">{label}</span>
      <span className="min-w-0 text-right text-muted-foreground">{children}</span>
    </div>
  );
}

function ActionRow({
  icon: Icon,
  children,
  ...props
}: { icon: LucideIcon; children: ReactNode } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-[15px] font-medium text-primary hover:bg-muted disabled:opacity-50"
      {...props}
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      <span className="flex-1">{children}</span>
      <ChevronRight className="size-4 text-muted-foreground/60" aria-hidden />
    </button>
  );
}

const PEOPLE_SHOWN = 4;

function People({ organizer, participants }: { organizer: string; participants: Participant[] }) {
  const [all, setAll] = useState(participants.length <= PEOPLE_SHOWN + 1);
  const shown = all ? participants : participants.slice(0, PEOPLE_SHOWN);
  const accepted = participants.filter((person) => person.response === "ACCEPTED").length;
  return (
    <Group label={`參與者 · ${accepted}/${participants.length} 已接受`}>
      <Value label="發起人">{organizer}</Value>
      {shown.map((person) => (
        <div key={person.id} className="flex min-h-12 items-center gap-3 px-3.5 py-2 text-[15px]">
          <MemberAvatar
            memberId={person.id}
            name={person.name}
            hasPhoto={person.hasPhoto}
            className="size-8 text-[12px]"
          />
          <span className="min-w-0 flex-1 truncate">{person.name}</span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[12px] font-medium",
              responses[person.response]?.className,
            )}
          >
            {responses[person.response]?.label ?? person.response}
          </span>
        </div>
      ))}
      {!all && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="min-h-11 w-full px-3.5 text-left text-[15px] text-primary hover:bg-muted"
        >
          顯示全部 {participants.length} 人
        </button>
      )}
    </Group>
  );
}

/** Long notes fold to a few lines; the agenda is there when wanted, not in the way. */
function Notes({ text }: { text: string }) {
  const long = text.length > 180 || text.split("\n").length > 5;
  const [open, setOpen] = useState(!long);
  return (
    <Group label="備註">
      <div className="px-3.5 py-3 text-[15px] leading-relaxed">
        <p className={cn("whitespace-pre-wrap", !open && "line-clamp-5")}>{text}</p>
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-1 text-[14px] font-medium text-primary"
          >
            顯示全部
          </button>
        )}
      </div>
    </Group>
  );
}

const linkLabel = (url: string) => {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return url;
  }
};

const deadlineLabel = (iso: string) =>
  new Date(iso).toLocaleString("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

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

  const when = whenLines(view.startsAt, view.endsAt, view.allDay);
  const joinable = Boolean(view.url) && !ended;
  const destructive =
    "w-full px-3.5 py-3 text-center text-[15px] font-medium text-destructive disabled:opacity-50";

  // Phone-calendar order: what and when first, the one thing to do next, then where, who,
  // notes and settings in grouped lists; destructive actions last, apart from the rest.
  return (
    <div className="grid gap-5 pt-1 pb-2">
      <header>
        {category && (
          <p className="mb-1 flex min-h-7 items-center gap-0.5">
            <CategoryTag category={category} className="text-[13px]" />
            {category === "PROGRESS" && (
              <InfoTip label={`${bookingCategory[category].label}說明`}>{progressIsPublic}</InfoTip>
            )}
          </p>
        )}
        <h2 className="text-[24px] leading-tight font-semibold text-balance">{view.title}</h2>
        <p className="mt-2 text-[15px] font-medium">{when.day}</p>
        <p className="text-[15px] text-muted-foreground tabular-nums">{when.time}</p>
        {detail.kind === "record" && (
          <p className="mt-3 inline-flex rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium text-muted-foreground">
            {detail.record.status}
          </p>
        )}
        {detail.kind === "public" && detail.event.pending && (
          <p className="mt-3 inline-flex rounded-full bg-warning-soft px-2.5 py-1 text-[12px] font-medium text-warning">
            待回覆，時間還沒確定
          </p>
        )}
        {detail.kind === "invitation" && (
          <p className="mt-3 inline-flex rounded-full bg-warning-soft px-2.5 py-1 text-[12px] font-medium text-warning">
            {detail.invitation.from} 邀請你 · {deadlineLabel(detail.invitation.expiresAt)} 前回覆
          </p>
        )}
        {event?.booking && ended && (
          <p className="mt-3 text-[13px] text-muted-foreground">這場會議已經結束。</p>
        )}
      </header>

      {joinable && (
        <Button asChild variant="secondary" className="h-11 w-full rounded-xl">
          <a href={view.url!} target="_blank" rel="noopener noreferrer">
            <Video aria-hidden />
            加入會議
          </a>
        </Button>
      )}

      {(view.location || view.url) && (
        <Group>
          {view.location && (
            <Row icon={MapPin}>
              <a
                href={mapLink(view.location)}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-border underline-offset-4 hover:decoration-foreground"
              >
                {view.location}
              </a>
            </Row>
          )}
          {view.url && (
            <Row icon={ExternalLink}>
              <a
                href={view.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-primary underline-offset-4 hover:underline"
              >
                {linkLabel(view.url)}
              </a>
            </Row>
          )}
        </Group>
      )}

      {view.booking && (
        <People organizer={view.booking.organizer} participants={view.booking.participants} />
      )}
      {detail.kind === "invitation" && (
        <People organizer={detail.invitation.from} participants={detail.invitation.participants} />
      )}
      {detail.kind === "organizing" && (
        <People organizer="你" participants={detail.booking.participants} />
      )}
      {detail.kind === "record" && detail.record.people && (
        <Group label="參與者">
          <Row icon={Users}>{detail.record.people}</Row>
        </Group>
      )}
      {detail.kind === "public" && (
        <Group label="參與者">
          <Value label="發起人">{detail.meeting.organizer}</Value>
          <Row icon={Users}>{detail.meeting.people.join("、")}</Row>
        </Group>
      )}

      {view.notes && <Notes text={view.notes} />}

      {event && (event.recurrence || event.alerts.length > 0 || !event.booking) && (
        <Group>
          {event.recurrence && <Value label="重複">{recurrenceLabel(event.recurrence)}</Value>}
          <Value label="提醒">
            {event.alerts.length > 0
              ? event.alerts.map((minutes) => alertLabel(minutes, event.allDay)).join("、")
              : "無"}
          </Value>
          {!event.booking && (
            <Value label="顯示為">{event.showAs === "FREE" ? "空閒（不擋預約）" : "忙碌"}</Value>
          )}
        </Group>
      )}

      {/* Everyday actions, as rows: change it, or bring more people in. */}
      {(detail.kind === "organizing" || (event && (!event.booking || !ended))) && (
        <Group>
          {event && (!event.booking || !ended) && (
            <ActionRow
              icon={event.booking ? Bell : Pencil}
              disabled={busy}
              onClick={() => onEdit(event)}
            >
              {event.booking ? "設定提醒" : "編輯行程"}
            </ActionRow>
          )}
          {detail.kind === "organizing" && (
            <ActionRow
              icon={UserPlus}
              disabled={busy}
              onClick={() =>
                onInvite(
                  detail.booking.bookingId,
                  detail.booking.participants.map((p) => p.id),
                )
              }
            >
              邀請更多人
            </ActionRow>
          )}
          {event?.booking?.isOrganizer && !ended && (
            <ActionRow
              icon={UserPlus}
              disabled={busy}
              onClick={() =>
                onInvite(
                  event.booking!.id,
                  event.booking!.participants.map((p) => p.id),
                )
              }
            >
              邀請更多人
            </ActionRow>
          )}
        </Group>
      )}

      {/* Destructive actions stand apart, at the end. */}
      {(detail.kind === "organizing" &&
        (detail.booking.status === "PENDING" || detail.booking.status === "CONFIRMED")) ||
      (event && (!event.booking || !ended)) ? (
        <Group>
          {detail.kind === "organizing" && detail.booking.status === "PENDING" && (
            <button
              type="button"
              disabled={busy}
              className={destructive}
              onClick={async () => {
                if (
                  await confirm(
                    `${namesOf(detail.booking.participants) || "受邀者"}會收到撤回通知，這個邀請移到「紀錄」。`,
                    { title: "撤回這個邀請？", confirmLabel: "撤回", destructive: true },
                  )
                )
                  void act(
                    () => withdrawBookingFn({ data: { bookingId: detail.booking.bookingId } }),
                    "已撤回邀請",
                  );
              }}
            >
              撤回邀請
            </button>
          )}
          {detail.kind === "organizing" && detail.booking.status === "CONFIRMED" && (
            <button
              type="button"
              disabled={busy}
              className={destructive}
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
            </button>
          )}
          {event?.booking && !ended && (
            <button
              type="button"
              disabled={busy}
              className={destructive}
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
            </button>
          )}
          {event && !event.booking && event.recurrence && (
            <EventDeletion
              event={event}
              scope="occurrence"
              label="只刪除這一次"
              run={run}
              onDeleted={onClose}
              className={destructive}
            />
          )}
          {event && !event.booking && (
            <EventDeletion
              event={event}
              scope="all"
              label={event.recurrence ? "刪除所有重複" : "刪除行程"}
              run={run}
              onDeleted={onClose}
              className={destructive}
            />
          )}
        </Group>
      ) : null}

      {/* Answering an invitation is the point of opening it: kept in reach at the bottom. */}
      {detail.kind === "invitation" && (
        <PanelFooter>
          <div className="grid grid-cols-2 gap-2">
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
          </div>
        </PanelFooter>
      )}
    </div>
  );
}
