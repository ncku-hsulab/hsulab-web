import { Check, Search } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TimeRange } from "@/features/booking/lib/booking-availability";
import { dayKey, dayLabel, timeLabel } from "@/features/booking/lib/calendar-view";
import { getBookingOptions } from "@/features/booking/server/calendar.functions";
import { inviteToBookingFn, requestBookingFn } from "@/features/booking/server/booking.functions";
import type { ActionResult } from "@/features/booking/hooks/use-calendar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { FieldRow, Group } from "./form-rows";
import type { PanelPage } from "./panel";

type Options = Awaited<ReturnType<typeof getBookingOptions>>;
export type Person = Options["recipients"][number];
export type ComposerStep = "people" | "details";

const maxPeople = 8;

/** "1 小時 30 分" for a range. */
export function lengthLabel(range: TimeRange) {
  const minutes = Math.round((range.endsAt.getTime() - range.startsAt.getTime()) / 60_000);
  const hours = Math.floor(minutes / 60);
  return [hours ? `${hours} 小時` : "", minutes % 60 ? `${minutes % 60} 分` : ""]
    .filter(Boolean)
    .join(" ");
}

/**
 * Picking people and the meeting's details. The time itself is chosen on the calendar,
 * which shows everyone's calendars (see CalendarApp's arranging mode). Also "invite more
 * people" to an existing meeting.
 */
export function useBookingComposer({
  run,
  onPeople,
  onDone,
}: {
  run: (action: () => Promise<ActionResult>, success: string) => Promise<boolean>;
  /** A new meeting: the people are chosen, go arrange a time on the calendar. */
  onPeople: (people: Person[]) => void;
  onDone: () => void;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  const [inviteTo, setInviteTo] = useState<{ bookingId: string; existing: string[] } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [slot, setSlot] = useState<TimeRange | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState({ purpose: "", location: "", url: "", notes: "" });
  const [sending, setSending] = useState(false);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setOptions(await getBookingOptions());
    } finally {
      setLoading(false);
    }
  }, []);

  const people = options?.recipients ?? [];
  const chosen = selected
    .map((personId) => people.find((person) => person.id === personId))
    .filter(Boolean) as Person[];

  const reset = () => {
    setInviteTo(null);
    setSelected([]);
    setSearch("");
    setSlot(null);
    setDetails({ purpose: "", location: "", url: "", notes: "" });
    setRequestKey(crypto.randomUUID());
  };

  const toggle = (personId: string) =>
    setSelected((current) =>
      current.includes(personId)
        ? current.filter((item) => item !== personId)
        : current.length >= maxPeople
          ? current
          : [...current, personId],
    );

  async function send() {
    if (!slot || !details.purpose.trim()) return;
    setSending(true);
    const ok = await run(
      () =>
        requestBookingFn({
          data: {
            participantIds: selected,
            startsAt: slot.startsAt.toISOString(),
            endsAt: slot.endsAt.toISOString(),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            requestKey,
            purpose: details.purpose.trim(),
            location: details.location.trim() || null,
            url: details.url.trim() || null,
            notes: details.notes.trim() || null,
          },
        }),
      selected.length > 1 ? `已邀請 ${selected.length} 人` : "已送出預約",
    );
    setSending(false);
    if (ok) {
      reset();
      onDone();
    }
  }

  async function invite() {
    if (!inviteTo || !selected.length) return;
    setSending(true);
    const ok = await run(
      () =>
        inviteToBookingFn({ data: { bookingId: inviteTo.bookingId, participantIds: selected } }),
      `已邀請 ${selected.length} 人`,
    );
    setSending(false);
    if (ok) {
      reset();
      onDone();
    }
  }

  const filtered = people.filter(
    (person) =>
      !inviteTo?.existing.includes(person.id) &&
      (!search.trim() || person.displayName.toLowerCase().includes(search.trim().toLowerCase())),
  );

  const peoplePage: PanelPage = {
    key: "people",
    title: inviteTo ? "邀請更多人" : "找誰約時間",
    info: "最多 8 人。選好後在行事曆上看大家的行程，直接拖曳選時間。",
    content: (
      <div className="grid gap-3 pt-1">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <label htmlFor={`${id}-search`} className="sr-only">
            搜尋成員
          </label>
          <input
            id={`${id}-search`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜尋成員"
            className="h-10 w-full rounded-xl bg-muted/60 pr-3 pl-9 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <AnimatePresence initial={false}>
          {chosen.length > 0 && (
            <motion.div
              initial={reduced ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="flex flex-wrap gap-1.5 overflow-hidden"
            >
              {chosen.map((person) => (
                <motion.button
                  layout={!reduced}
                  key={person.id}
                  type="button"
                  onClick={() => toggle(person.id)}
                  className="flex items-center gap-1.5 rounded-full bg-primary py-1 pr-2.5 pl-1 text-[12.5px] text-primary-foreground"
                  aria-label={`移除 ${person.displayName}`}
                >
                  <MemberAvatar
                    memberId={person.id}
                    name={person.displayName}
                    hasPhoto={person.hasPhoto}
                    className="size-5 text-[10px]"
                  />
                  {person.displayName}
                </motion.button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        {loading && !options ? (
          <p className="py-6 text-center text-[13px] text-muted-foreground">正在讀取成員…</p>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-muted-foreground">沒有可邀請的成員。</p>
        ) : (
          <ul className="grid gap-0.5">
            {filtered.map((person) => {
              const on = selected.includes(person.id);
              return (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => toggle(person.id)}
                    aria-pressed={on}
                    disabled={!on && (selected.length >= maxPeople || !person.accepting)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 text-left transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    <MemberAvatar
                      memberId={person.id}
                      name={person.displayName}
                      hasPhoto={person.hasPhoto}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">
                        {person.displayName}
                      </span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {!person.accepting ? "目前不開放別人約" : person.title || "成員"}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "grid size-6 place-items-center rounded-full ring-1 transition-colors",
                        on ? "bg-primary text-primary-foreground ring-primary" : "ring-border",
                      )}
                      aria-hidden
                    >
                      {on && <Check className="size-3.5" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    ),
    footer: inviteTo ? (
      <Button
        className="w-full"
        disabled={!selected.length || sending}
        onClick={() => void invite()}
      >
        {sending ? "送出中…" : selected.length ? `邀請 ${selected.length} 人` : "選擇要邀請的人"}
      </Button>
    ) : (
      <Button className="w-full" disabled={!selected.length} onClick={() => onPeople(chosen)}>
        {selected.length ? `在行事曆上選時間（${selected.length} 人）` : "選擇至少一位"}
      </Button>
    ),
  };

  const detailsPage: PanelPage = {
    key: "details",
    title: "會議內容",
    info: "每個人會各自收到邀請並回覆；有人接受就成立，有人婉拒不會取消，之後還能再邀請別人。",
    content: (
      <div className="grid gap-4 pt-1">
        <div className="rounded-2xl bg-primary/8 px-3.5 py-3 text-[13px] leading-relaxed">
          <p className="font-medium">{chosen.map((person) => person.displayName).join("、")}</p>
          {slot && (
            <p className="text-muted-foreground tabular-nums">
              {dayLabel(dayKey(slot.startsAt))} {timeLabel(slot.startsAt)}–{timeLabel(slot.endsAt)}
              （{lengthLabel(slot)}）
            </p>
          )}
        </div>
        <Group>
          <FieldRow
            id={`${id}-purpose`}
            label="主題（必填）"
            value={details.purpose}
            onChange={(purpose) => setDetails({ ...details, purpose })}
            maxLength={200}
            required
            focusOnOpen
          />
          <FieldRow
            id={`${id}-place`}
            label="地點"
            value={details.location}
            onChange={(location) => setDetails({ ...details, location })}
            maxLength={300}
          />
          <FieldRow
            id={`${id}-link`}
            label="會議連結（Google Meet、Teams…）"
            type="url"
            inputMode="url"
            value={details.url}
            onChange={(url) => setDetails({ ...details, url })}
            maxLength={2000}
          />
          <div className="px-3.5 py-2">
            <label htmlFor={`${id}-notes`} className="sr-only">
              備註
            </label>
            <textarea
              id={`${id}-notes`}
              value={details.notes}
              onChange={(event) => setDetails({ ...details, notes: event.target.value })}
              placeholder="備註（議程、需要準備的資料…）"
              maxLength={4000}
              rows={3}
              className="w-full resize-y bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
            />
          </div>
        </Group>
      </div>
    ),
    footer: (
      <Button
        className="w-full"
        disabled={!details.purpose.trim() || sending}
        onClick={() => void send()}
      >
        {sending ? "送出中…" : "送出邀請"}
      </Button>
    ),
  };

  return {
    pages: { people: peoplePage, details: detailsPage } as Record<ComposerStep, PanelPage>,
    chosen,
    /** The time dragged on the calendar; the details page shows and sends it. */
    setSlot,
    remove: (personId: string) => toggle(personId),
    startNew() {
      reset();
      void load();
    },
    /** Back to the people page while arranging, keeping who is chosen. */
    editPeople() {
      if (!options) void load();
    },
    startInvite(bookingId: string, existing: string[]) {
      reset();
      setInviteTo({ bookingId, existing });
      void load();
    },
    reset,
  };
}
