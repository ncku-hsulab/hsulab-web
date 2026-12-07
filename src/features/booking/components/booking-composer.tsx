import { Check, ChevronRight, Search } from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useCallback, useId, useState } from "react";
import { keyboardTransition } from "@ncku-hsulab/ui/lib/keyboard-viewport";
import { PageState } from "@ncku-hsulab/ui/loading";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  bookingCategories,
  bookingCategory,
  progressIsPublic,
  purposeFor,
  type BookingCategory,
} from "@/features/booking/lib/booking-categories";
import type { TimeRange } from "@/features/booking/lib/booking-availability";
import { dayKey, dayLabel, timeLabel } from "@/features/booking/lib/calendar-view";
import { getBookingOptions } from "@/features/booking/server/calendar.functions";
import { inviteToBookingFn, requestBookingFn } from "@/features/booking/server/booking.functions";
import type { ActionResult } from "@/features/booking/hooks/use-calendar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { categoryDot, categoryFill } from "./category-tag";
import { FieldRow, Group, ItemRow } from "./form-rows";
import { PanelNavActions, PanelNavButton, type PanelPage } from "./panel";
import { DocLink } from "@/features/docs/doc-link";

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

function statusLabel({ status }: Person) {
  if (!status) return "";
  if (status.kind === "busy")
    return status.until ? `忙碌到 ${timeLabel(new Date(status.until))}` : "整天忙碌";
  return { free: "現在有空", off: "休假中", outside: "工作時間外" }[status.kind];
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
  onCancel,
  onFailed,
}: {
  run: (action: () => Promise<ActionResult>, success: string) => Promise<boolean>;
  /** A new meeting: the people are chosen, go arrange a time on the calendar. */
  onPeople: (people: Person[]) => void;
  onDone: () => void;
  /** 取消 on the title line: back to where the sheet was opened from. */
  onCancel: () => void;
  /** Sending was refused: what is shown may be out of date. */
  onFailed: () => void;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  const [inviteTo, setInviteTo] = useState<{ bookingId: string; existing: string[] } | null>(null);
  // A new meeting whose people are not chosen yet: a teacher can be picked in one tap.
  const [direct, setDirect] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [slot, setSlot] = useState<TimeRange | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState<BookingCategory | null>(null);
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
    setDirect(false);
    setSelected([]);
    setSearch("");
    setSlot(null);
    setCategory(null);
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
    if (sending || !slot || !category || !details.purpose.trim()) return;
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
            category,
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
    } else onFailed();
  }

  async function invite() {
    if (sending || !inviteTo || !selected.length) return;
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

  const groups = [
    { label: "老師", people: filtered.filter((person) => person.teacher) },
    {
      label: "最近約過",
      people: filtered
        .filter((person) => !person.teacher && person.recent !== null)
        .sort((a, b) => a.recent! - b.recent!),
    },
    {
      label: "其他成員",
      people: filtered.filter((person) => !person.teacher && person.recent === null),
    },
  ].filter((group) => group.people.length > 0);
  const pick = (picked: Person[]) => {
    setDirect(false);
    onPeople(picked);
  };

  const peoplePage: PanelPage = {
    key: "people",
    title: inviteTo ? "邀請更多人" : "找誰約時間",
    form: true,
    info: (
      <>
        點老師會直接到行事曆選時間，之後仍可加人。最多 8
        人，選好後在行事曆上看大家的行程，直接拖曳選時間。{" "}
        <DocLink topic="booking" section="rules" variant="info" />
      </>
    ),
    content: (
      // On phones the page keeps the sheet's full height, so typing a search (fewer results)
      // never shrinks the sheet and drags the field down; the field stays pinned on top.
      <div
        className="grid content-start gap-3 max-lg:min-h-[calc(var(--sheet-max)-5.5rem-var(--sheet-pb))]"
        style={keyboardTransition("min-height")}
      >
        <div className="sticky top-0 z-10 -mx-1 bg-background px-1 pt-1">
          <Search
            className="pointer-events-none absolute top-[calc(50%+2px)] left-4 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <label htmlFor={`${id}-search`} className="sr-only">
            搜尋成員
          </label>
          <input
            id={`${id}-search`}
            data-autofocus=""
            data-tour="booking-people"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜尋成員"
            className="h-10 w-full rounded-xl bg-muted/60 pr-3 pl-9 text-[14px] outline-none focus:inset-ring focus:inset-ring-ring/60"
          />
        </div>
        <AnimatePresence initial={false}>
          {chosen.length > 0 && (
            <m.div
              initial={reduced ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="-m-1 flex flex-wrap gap-1.5 overflow-hidden p-1"
            >
              {chosen.map((person) => (
                <m.button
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
                </m.button>
              ))}
            </m.div>
          )}
        </AnimatePresence>
        <PageState
          status={loading && !options ? "loading" : "ready"}
          skeleton={<ListSkeleton variant="profile" rows={5} />}
          className="grid content-start gap-3"
        >
          {loading && !options ? null : filtered.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">沒有可邀請的成員。</p>
          ) : (
            groups.map((group) => (
              <section key={group.label} className="grid gap-0.5">
                {groups.length > 1 && (
                  <h3 className="px-2 pt-1 text-[12px] font-medium text-muted-foreground">
                    {group.label}
                  </h3>
                )}
                <ul className="grid gap-0.5">
                  {group.people.map((person) => {
                    const on = selected.includes(person.id);
                    // One tap on a teacher goes straight to the calendar.
                    const straight = direct && !selected.length && person.teacher;
                    return (
                      <li key={person.id}>
                        <button
                          type="button"
                          onClick={() => {
                            toggle(person.id);
                            if (straight) pick([person]);
                          }}
                          aria-pressed={straight ? undefined : on}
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
                              {[
                                person.title,
                                person.accepting ? statusLabel(person) : "目前不開放別人約",
                              ]
                                .filter(Boolean)
                                .join(" · ") || "成員"}
                            </span>
                          </span>
                          {straight ? (
                            <span className="flex items-center gap-0.5 text-[13px] font-medium text-primary">
                              選時間
                              <ChevronRight className="size-4" aria-hidden />
                            </span>
                          ) : (
                            <span
                              className={cn(
                                "grid size-6 place-items-center rounded-full ring-1 transition-colors",
                                on
                                  ? "bg-primary text-primary-foreground ring-primary"
                                  : "ring-border",
                              )}
                              aria-hidden
                            >
                              {on && <Check className="size-3.5" />}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </PageState>
        <PanelNavActions
          cancel={<PanelNavButton onClick={onCancel}>取消</PanelNavButton>}
          confirm={
            inviteTo ? (
              <PanelNavButton
                strong
                disabled={!selected.length}
                busy={sending}
                onClick={() => void invite()}
              >
                邀請
              </PanelNavButton>
            ) : (
              <PanelNavButton strong disabled={!selected.length} onClick={() => pick(chosen)}>
                選時間
              </PanelNavButton>
            )
          }
        />
      </div>
    ),
  };

  const detailsPage: PanelPage = {
    key: "details",
    title: "會議內容",
    form: true,
    info: (
      <>
        每個人會各自收到邀請並回覆；有人接受就成立，有人婉拒不會取消，之後還能再邀請別人。{" "}
        <DocLink topic="booking" section="states" variant="info" />
      </>
    ),
    content: (
      <div className="grid gap-4 pt-1">
        <div className="rounded-2xl bg-primary/8 px-3.5 py-3 text-[13px] leading-relaxed">
          <p className="font-medium">{chosen.map((person) => person.displayName).join("、")}</p>
          {slot && (
            <p className="text-muted-foreground tabular-nums">
              <span className="whitespace-nowrap">{dayLabel(dayKey(slot.startsAt))}</span>{" "}
              <span className="whitespace-nowrap">
                {timeLabel(slot.startsAt)}–{timeLabel(slot.endsAt)}（{lengthLabel(slot)}）
              </span>
            </p>
          )}
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-2 px-1 text-[13px] font-medium">這次要談什麼？</legend>
          <div className="grid grid-cols-2 gap-2">
            {bookingCategories.map((key) => (
              <label
                key={key}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl px-3.5 text-[14px] font-medium transition-colors focus-inset-within",
                  category === key ? categoryFill[key] : "bg-muted/60 hover:bg-muted",
                )}
              >
                <input
                  type="radio"
                  name={`${id}-category`}
                  className="sr-only"
                  checked={category === key}
                  onChange={() => {
                    setCategory(key);
                    setDetails((current) => ({
                      ...current,
                      purpose: purposeFor(key, current.purpose),
                    }));
                  }}
                />
                {bookingCategory[key].label}
                {category === key ? (
                  <Check className="size-4" aria-hidden />
                ) : (
                  <span className={cn("size-2.5 rounded-full", categoryDot[key])} aria-hidden />
                )}
              </label>
            ))}
          </div>
          <AnimatePresence initial={false}>
            {category === "PROGRESS" && (
              <m.p
                initial={reduced ? false : { height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden px-1 text-[12.5px] leading-relaxed text-muted-foreground"
              >
                {progressIsPublic}
              </m.p>
            )}
          </AnimatePresence>
        </fieldset>
        <Group>
          <FieldRow
            id={`${id}-purpose`}
            label="主題（必填）"
            value={details.purpose}
            onChange={(purpose) => setDetails({ ...details, purpose })}
            maxLength={200}
            required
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
          <ItemRow>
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
          </ItemRow>
        </Group>
        <PanelNavActions
          cancel={<PanelNavButton onClick={onCancel}>取消</PanelNavButton>}
          confirm={
            <PanelNavButton
              strong
              data-tour="booking-send"
              disabled={!category || !details.purpose.trim()}
              busy={sending}
              onClick={() => void send()}
            >
              送出
            </PanelNavButton>
          }
        />
      </div>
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
      setDirect(true);
      void load();
    },
    /** A new meeting with this person already chosen (成員行事曆's 約時間). */
    startWith(personId: string) {
      reset();
      setSelected([personId]);
      // Returned so the opener can show the sheet once the people are in.
      return load();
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
