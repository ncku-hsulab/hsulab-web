import { Check, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  intersectRanges,
  subtractRanges,
  type TimeRange,
} from "@/features/booking/lib/booking-availability";
import {
  addDays,
  dayKey,
  dayLabel,
  dayStart,
  startOfWeek,
  timeLabel,
} from "@/features/booking/lib/calendar-view";
import { getBookingOptions } from "@/features/booking/server/calendar.functions";
import { inviteToBookingFn, requestBookingFn } from "@/features/booking/server/booking.functions";
import type { ActionResult } from "@/features/booking/hooks/use-calendar";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";
import { Segmented } from "@/features/workspace/components/segmented";
import { FieldRow, Group } from "./form-rows";
import type { PanelPage } from "./panel";

type Options = Awaited<ReturnType<typeof getBookingOptions>>;
type Person = Options["recipients"][number];
export type ComposerStep = "people" | "time" | "details";

const maxPeople = 8;
const parse = (ranges: { startsAt: string; endsAt: string }[]): TimeRange[] =>
  ranges.map((range) => ({ startsAt: new Date(range.startsAt), endsAt: new Date(range.endsAt) }));

/**
 * New meeting (people → time → details) or "invite more people" to an existing one.
 * The time page offers only slots where everyone chosen — and the organizer — is free.
 */
export function useBookingComposer({
  run,
  push,
  onDone,
}: {
  run: (action: () => Promise<ActionResult>, success: string) => Promise<boolean>;
  push: (step: ComposerStep) => void;
  onDone: () => void;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  const [inviteTo, setInviteTo] = useState<{ bookingId: string; existing: string[] } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [week, setWeek] = useState(() => startOfWeek(dayKey(new Date())));
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [duration, setDuration] = useState(30);
  const [slot, setSlot] = useState<TimeRange | null>(null);
  // Default-open members are bookable around the clock; offer daytime first.
  const [allHours, setAllHours] = useState(false);
  const [options, setOptions] = useState<Options | null>(null);
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState({ purpose: "", location: "", url: "", notes: "" });
  const [sending, setSending] = useState(false);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());

  // Read when the composer opens or the week changes, not on every calendar load.
  const [loadedAt, setLoadedAt] = useState(0);
  const load = useCallback(async (from: string) => {
    setLoading(true);
    try {
      const startsAt = dayStart(from);
      const endsAt = dayStart(addDays(from, 7));
      setOptions(
        await getBookingOptions({
          data: { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
        }),
      );
      setLoadedAt(Date.now());
    } finally {
      setLoading(false);
    }
  }, []);

  const people = options?.recipients ?? [];
  const chosen = selected
    .map((personId) => people.find((person) => person.id === personId))
    .filter(Boolean) as Person[];
  const durations = useMemo(() => {
    const sets = chosen.map((person) => person.durations);
    const common = sets.length
      ? sets.reduce((all, list) => all.filter((value) => list.includes(value)))
      : [30, 60];
    return common.length ? common : [30];
  }, [chosen]);
  const effectiveDuration = durations.includes(duration) ? duration : durations[0]!;
  const common = useMemo(
    () =>
      chosen.length
        ? subtractRanges(
            intersectRanges(chosen.map((person) => parse(person.availability))),
            parse(options?.viewerBusy ?? []),
          )
        : [],
    [chosen, options],
  );
  const daytime = (range: TimeRange) =>
    range.startsAt.getHours() >= 7 &&
    (range.endsAt.getHours() < 22 ||
      (range.endsAt.getHours() === 22 && range.endsAt.getMinutes() === 0)) &&
    dayKey(range.startsAt) === dayKey(range.endsAt);
  const allSlotsFor = (key: string) => {
    const start = dayStart(key).getTime();
    const end = dayStart(addDays(key, 1)).getTime();
    const length = effectiveDuration * 60_000;
    const step = 15 * 60_000;
    const found: TimeRange[] = [];
    for (const range of common) {
      let at = Math.ceil(Math.max(range.startsAt.getTime(), start, loadedAt) / step) * step;
      while (at + length <= Math.min(range.endsAt.getTime(), end)) {
        found.push({ startsAt: new Date(at), endsAt: new Date(at + length) });
        at += step;
      }
    }
    return found;
  };
  const slotsFor = (key: string) =>
    allHours ? allSlotsFor(key) : allSlotsFor(key).filter(daytime);
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const slots = slotsFor(day);
  const hiddenSlots = allSlotsFor(day).length - slots.length;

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
    title: inviteTo ? "邀請更多人" : "選擇對象",
    info: "最多 8 人。顯示「暫停預約」的成員目前不開放被約。",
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
          <p className="py-6 text-center text-[13px] text-muted-foreground">沒有可預約的成員。</p>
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
                        {!person.accepting ? "目前暫停預約" : person.title || "成員"}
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
      <Button className="w-full" disabled={!selected.length} onClick={() => push("time")}>
        {selected.length ? `下一步：找共同時間（${selected.length} 人）` : "選擇至少一位"}
      </Button>
    ),
  };

  const timePage: PanelPage = {
    key: "time",
    title: "選擇時間",
    info: "只列出所有人（包含你）都有空、且符合每個人預約規則的時段。綠點代表那天有共同空檔。",
    content: (
      <div className="grid gap-4 pt-1">
        <div className="flex items-center justify-between gap-2">
          <Segmented
            label="會議長度"
            value={String(effectiveDuration)}
            options={durations.map((minutes) => ({
              value: String(minutes),
              label: `${minutes} 分鐘`,
            }))}
            onChange={(value) => {
              setDuration(Number(value));
              setSlot(null);
            }}
          />
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="上一週"
              disabled={week <= startOfWeek(dayKey(new Date()))}
              onClick={() => {
                setWeek(addDays(week, -7));
                void load(addDays(week, -7));
              }}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="下一週"
              onClick={() => {
                setWeek(addDays(week, 7));
                void load(addDays(week, 7));
              }}
            >
              <ChevronRight />
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {weekDays.map((key) => {
            const count = slotsFor(key).length;
            const active = key === day;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setDay(key);
                  setSlot(null);
                }}
                className={cn(
                  "relative flex flex-col items-center gap-0.5 rounded-xl py-2 text-[12px] transition-colors",
                  active
                    ? "text-primary-foreground"
                    : count
                      ? "hover:bg-muted"
                      : "text-muted-foreground",
                )}
                aria-pressed={active}
                aria-label={`${dayLabel(key)}，${count} 個可選時段`}
              >
                {active && (
                  <motion.span
                    layoutId={`${id}-day`}
                    className="absolute inset-0 rounded-xl bg-primary"
                    transition={{ type: "spring", stiffness: 500, damping: 40 }}
                  />
                )}
                <span className="relative">
                  {new Intl.DateTimeFormat("zh-TW", { weekday: "narrow" }).format(dayStart(key))}
                </span>
                <strong className="relative text-[15px] tabular-nums">
                  {dayStart(key).getDate()}
                </strong>
                <span
                  className={cn(
                    "relative size-1.5 rounded-full",
                    count ? (active ? "bg-primary-foreground" : "bg-success") : "bg-transparent",
                  )}
                />
              </button>
            );
          })}
        </div>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={`${day}:${effectiveDuration}`}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="grid gap-2"
          >
            <p className="text-[13px] text-muted-foreground">
              {dayLabel(day)} · 所有人都有空的時間
            </p>
            {loading ? (
              <p className="py-6 text-center text-[13px] text-muted-foreground">正在比對時間…</p>
            ) : slots.length === 0 ? (
              <p className="rounded-2xl bg-muted/45 px-4 py-6 text-center text-[13px] text-muted-foreground">
                這天沒有共同空檔。換一天，或減少人數再試。
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((option) => {
                  const on = slot?.startsAt.getTime() === option.startsAt.getTime();
                  return (
                    <button
                      key={option.startsAt.toISOString()}
                      type="button"
                      onClick={() => setSlot(option)}
                      aria-pressed={on}
                      className={cn(
                        "h-11 rounded-xl text-[14px] font-medium tabular-nums ring-1 transition-colors",
                        on
                          ? "bg-primary text-primary-foreground ring-primary"
                          : "ring-border hover:bg-muted",
                      )}
                    >
                      {timeLabel(option.startsAt)}
                    </button>
                  );
                })}
              </div>
            )}
            {(hiddenSlots > 0 || allHours) && (
              <Button
                variant="ghost"
                size="sm"
                className="justify-self-start"
                onClick={() => setAllHours(!allHours)}
              >
                {allHours ? "只顯示 07:00–22:00" : `顯示清晨與深夜時段（${hiddenSlots}）`}
              </Button>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    ),
    footer: (
      <Button className="w-full" disabled={!slot} onClick={() => push("details")}>
        {slot ? `下一步：${timeLabel(slot.startsAt)}–${timeLabel(slot.endsAt)}` : "選擇一個時間"}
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
            <p className="text-muted-foreground">
              {dayLabel(dayKey(slot.startsAt))} {timeLabel(slot.startsAt)}–{timeLabel(slot.endsAt)}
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
    pages: { people: peoplePage, time: timePage, details: detailsPage } as Record<
      ComposerStep,
      PanelPage
    >,
    startNew() {
      reset();
      void load(week);
    },
    startInvite(bookingId: string, existing: string[]) {
      reset();
      setInviteTo({ bookingId, existing });
      void load(week);
    },
  };
}
