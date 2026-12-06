import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId, useState, type FormEvent } from "react";
import { Switch } from "@ncku-hsulab/ui/switch";
import { addDays, alertLabel, dayKey, dayStart } from "@/features/booking/lib/calendar-view";
import { createEventFn, updateEventFn } from "@/features/booking/server/booking.functions";
import type { ActionResult, CalendarEvent } from "@/features/booking/hooks/use-calendar";
import { Segmented } from "@/features/workspace/components/segmented";
import { FieldRow, Group, Row, inputClass } from "./form-rows";
import { PanelNavActions, PanelNavButton } from "./panel";

type Repeat = "none" | "daily" | "weekly" | "biweekly" | "monthly" | "yearly";
const repeatChoices: { value: Repeat; label: string }[] = [
  { value: "none", label: "永不" },
  { value: "daily", label: "每天" },
  { value: "weekly", label: "每週" },
  { value: "biweekly", label: "每兩週" },
  { value: "monthly", label: "每月" },
  { value: "yearly", label: "每年" },
];
const timedAlerts = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
const allDayAlerts = [-540, 900, 2340, 9540];

type Draft = {
  title: string;
  location: string;
  url: string;
  notes: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  repeat: Repeat;
  repeatEnd: "never" | "date" | "count";
  until: string;
  count: number;
  alerts: number[];
  showAs: "BUSY" | "FREE";
  isPublic: boolean;
};

const hhmm = (date: Date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
const at = (day: string, time: string) => {
  const [h, m] = time.split(":").map(Number);
  const date = dayStart(day);
  date.setHours(h!, m!, 0, 0);
  return date;
};

function fromRule(rule: string | null): Pick<Draft, "repeat" | "repeatEnd" | "until" | "count"> {
  const fields = Object.fromEntries((rule ?? "").split(";").map((part) => part.split("=")));
  const interval = Number(fields.INTERVAL ?? 1);
  const repeat: Repeat = !rule
    ? "none"
    : fields.FREQ === "DAILY"
      ? "daily"
      : fields.FREQ === "WEEKLY"
        ? interval === 2
          ? "biweekly"
          : "weekly"
        : fields.FREQ === "MONTHLY"
          ? "monthly"
          : "yearly";
  const until = fields.UNTIL as string | undefined;
  return {
    repeat,
    repeatEnd: fields.COUNT ? "count" : until ? "date" : "never",
    until: until ? `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}` : "",
    count: Number(fields.COUNT ?? 10),
  };
}

/** The draft's start and end; an all-day event ends at the start of the day after. */
function draftRange(draft: Draft) {
  return draft.allDay
    ? { startsAt: dayStart(draft.startDate), endsAt: dayStart(addDays(draft.endDate, 1)) }
    : { startsAt: at(draft.startDate, draft.startTime), endsAt: at(draft.endDate, draft.endTime) };
}

/** A new event's defaults, from 個人設定 › 行事曆偏好. */
export type EventDefaults = { lengthMinutes: number; alertMinutes: number | null };

function initialDraft(
  event: CalendarEvent | null,
  range: { startsAt: Date; endsAt: Date } | null,
  defaults: EventDefaults = { lengthMinutes: 60, alertMinutes: 15 },
): Draft {
  if (event) {
    const start = new Date(event.seriesStartsAt);
    const end = new Date(event.seriesEndsAt);
    const lastDay = event.allDay ? new Date(end.getTime() - 1) : end;
    return {
      title: event.title,
      location: event.location ?? "",
      url: event.url ?? "",
      notes: event.notes ?? "",
      allDay: event.allDay,
      startDate: dayKey(start),
      startTime: hhmm(start),
      endDate: dayKey(lastDay),
      endTime: hhmm(end),
      ...fromRule(event.recurrence),
      alerts: event.alerts,
      showAs: event.showAs,
      isPublic: event.isPublic,
    };
  }
  const start = range?.startsAt ?? new Date(Math.ceil(Date.now() / 1_800_000) * 1_800_000);
  const end = range?.endsAt ?? new Date(start.getTime() + defaults.lengthMinutes * 60_000);
  return {
    title: "",
    location: "",
    url: "",
    notes: "",
    allDay: false,
    startDate: dayKey(start),
    startTime: hhmm(start),
    endDate: dayKey(end),
    endTime: hhmm(end),
    repeat: "none",
    repeatEnd: "never",
    until: "",
    count: 10,
    alerts: defaults.alertMinutes === null ? [] : [defaults.alertMinutes],
    showAs: "BUSY",
    // Approved 2026-10-08: new events are public unless marked otherwise.
    isPublic: true,
  };
}

/**
 * New or edit event, laid out like the iPhone's: what, when, repeat, alerts, show as,
 * link and notes. A booking's event only edits its own alerts.
 */
export function EventForm({
  event,
  range,
  defaults,
  run,
  onDone,
  onCancel = onDone,
}: {
  event: CalendarEvent | null;
  range: { startsAt: Date; endsAt: Date } | null;
  defaults?: EventDefaults;
  run: (action: () => Promise<ActionResult>, success: string) => Promise<boolean>;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  const [draft, setDraft] = useState(() => initialDraft(event, range, defaults));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const bookingOnly = Boolean(event?.booking);
  const alerts = draft.allDay ? allDayAlerts : timedAlerts;
  const span = draftRange(draft);
  // 新增 waits for what the server would refuse anyway: a title and an end after the start.
  const valid = bookingOnly || (Boolean(draft.title.trim()) && span.endsAt > span.startsAt);

  // Moving the start keeps the duration, as the iPhone does.
  const moveStart = (date: string, time: string) =>
    setDraft((current) => {
      const before = at(current.startDate, current.allDay ? "00:00" : current.startTime);
      const after = at(date, current.allDay ? "00:00" : time);
      const length =
        at(current.endDate, current.allDay ? "00:00" : current.endTime).getTime() -
        before.getTime();
      const end = new Date(after.getTime() + Math.max(length, 0));
      return {
        ...current,
        startDate: date,
        startTime: time,
        endDate: dayKey(end),
        endTime: hhmm(end),
      };
    });

  async function submit(form: FormEvent) {
    form.preventDefault();
    setError("");
    const { startsAt, endsAt } = draftRange(draft);
    if (!bookingOnly && (!draft.title.trim() || endsAt <= startsAt))
      return setError(!draft.title.trim() ? "請輸入標題。" : "結束時間需晚於開始時間。");
    const recurrence =
      draft.repeat === "none"
        ? null
        : {
            freq: (
              {
                daily: "DAILY",
                weekly: "WEEKLY",
                biweekly: "WEEKLY",
                monthly: "MONTHLY",
                yearly: "YEARLY",
              } as const
            )[draft.repeat],
            interval: draft.repeat === "biweekly" ? 2 : 1,
            ...(draft.repeatEnd === "date" && draft.until
              ? {
                  until: new Date(dayStart(addDays(draft.until, 1)).getTime() - 1000).toISOString(),
                }
              : {}),
            ...(draft.repeatEnd === "count"
              ? { count: Math.min(Math.max(draft.count, 2), 1000) }
              : {}),
          };
    const input = {
      title: bookingOnly ? event!.title : draft.title.trim(),
      location: draft.location.trim() || null,
      url: draft.url.trim() || null,
      notes: draft.notes.trim() || null,
      allDay: draft.allDay,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      recurrence,
      alerts: draft.alerts,
      showAs: draft.showAs,
      isPublic: draft.isPublic,
    };
    setSaving(true);
    const ok = await run(
      () =>
        event
          ? updateEventFn({ data: { ...input, eventId: event.id } })
          : createEventFn({ data: input }),
      event ? "已更新行程" : "已新增行程",
    );
    setSaving(false);
    if (ok) onDone();
  }

  return (
    <form id={`${id}-form`} onSubmit={(form) => void submit(form)} className="grid gap-4 pt-1">
      {bookingOnly ? (
        <p className="rounded-2xl bg-muted/45 px-3.5 py-3 text-[13px] leading-relaxed text-muted-foreground">
          預約的時間與內容由發起人管理；你可以設定自己的提醒。
        </p>
      ) : (
        <>
          <Group>
            <FieldRow
              id={`${id}-title`}
              label="標題"
              value={draft.title}
              onChange={(v) => set("title", v)}
              maxLength={200}
              required
              focusOnOpen={!event}
            />
            <FieldRow
              id={`${id}-location`}
              label="地點或視訊會議"
              value={draft.location}
              onChange={(v) => set("location", v)}
              maxLength={300}
            />
          </Group>
          <Group>
            <Row label="全天" htmlFor={`${id}-allday`}>
              <Switch
                id={`${id}-allday`}
                checked={draft.allDay}
                onCheckedChange={(checked) =>
                  setDraft((current) => ({
                    ...current,
                    allDay: checked,
                    alerts: checked ? [-540] : [15],
                    showAs: checked ? "FREE" : "BUSY",
                  }))
                }
              />
            </Row>
            <Row label="開始" htmlFor={`${id}-start-date`}>
              <input
                id={`${id}-start-date`}
                type="date"
                required
                value={draft.startDate}
                onChange={(e) => moveStart(e.target.value, draft.startTime)}
                className={inputClass}
              />
              <AnimatePresence initial={false}>
                {!draft.allDay && (
                  <motion.input
                    key="start-time"
                    initial={reduced ? false : { opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: "auto" }}
                    exit={{ opacity: 0, width: 0 }}
                    aria-label="開始時間"
                    type="time"
                    step={300}
                    required
                    value={draft.startTime}
                    onChange={(e) => moveStart(draft.startDate, e.target.value)}
                    className={inputClass}
                  />
                )}
              </AnimatePresence>
            </Row>
            <Row label="結束" htmlFor={`${id}-end-date`}>
              <input
                id={`${id}-end-date`}
                type="date"
                required
                value={draft.endDate}
                min={draft.startDate}
                onChange={(e) => set("endDate", e.target.value)}
                className={inputClass}
              />
              <AnimatePresence initial={false}>
                {!draft.allDay && (
                  <motion.input
                    key="end-time"
                    initial={reduced ? false : { opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: "auto" }}
                    exit={{ opacity: 0, width: 0 }}
                    aria-label="結束時間"
                    type="time"
                    step={300}
                    required
                    value={draft.endTime}
                    onChange={(e) => set("endTime", e.target.value)}
                    className={inputClass}
                  />
                )}
              </AnimatePresence>
            </Row>
          </Group>
          <Group>
            <Row label="重複" htmlFor={`${id}-repeat`}>
              <select
                id={`${id}-repeat`}
                value={draft.repeat}
                onChange={(e) => set("repeat", e.target.value as Repeat)}
                className={inputClass}
              >
                {repeatChoices.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </Row>
            <AnimatePresence initial={false}>
              {draft.repeat !== "none" && (
                <motion.div
                  key="repeat-end"
                  initial={reduced ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <Row label="結束重複" htmlFor={`${id}-repeat-end`}>
                    <select
                      id={`${id}-repeat-end`}
                      value={draft.repeatEnd}
                      onChange={(e) => set("repeatEnd", e.target.value as Draft["repeatEnd"])}
                      className={inputClass}
                    >
                      <option value="never">永不</option>
                      <option value="date">於日期</option>
                      <option value="count">重複次數</option>
                    </select>
                    {draft.repeatEnd === "date" && (
                      <input
                        aria-label="重複結束日期"
                        type="date"
                        required
                        min={draft.startDate}
                        value={draft.until}
                        onChange={(e) => set("until", e.target.value)}
                        className={inputClass}
                      />
                    )}
                    {draft.repeatEnd === "count" && (
                      <input
                        aria-label="重複次數"
                        type="number"
                        min={2}
                        max={1000}
                        value={draft.count}
                        onChange={(e) => set("count", Number(e.target.value))}
                        className={`${inputClass} w-20`}
                      />
                    )}
                  </Row>
                </motion.div>
              )}
            </AnimatePresence>
          </Group>
        </>
      )}
      <Group>
        {[0, 1].map((index) => {
          if (index === 1 && draft.alerts.length === 0) return null;
          const value = draft.alerts[index];
          return (
            <Row
              key={index}
              label={index === 0 ? "提醒" : "第二個提醒"}
              htmlFor={`${id}-alert-${index}`}
              info={
                index === 0
                  ? "提醒會以你在「個人設定」選的方式送出（PWA 推播或 email）。"
                  : undefined
              }
            >
              <select
                id={`${id}-alert-${index}`}
                value={value === undefined ? "none" : String(value)}
                onChange={(e) => {
                  const next = [...draft.alerts];
                  if (e.target.value === "none") next.splice(index, 1);
                  else next[index] = Number(e.target.value);
                  set("alerts", [...new Set(next)].slice(0, 2));
                }}
                className={inputClass}
              >
                <option value="none">無</option>
                {alerts.map((minutes) => (
                  <option
                    key={minutes}
                    value={minutes}
                    disabled={draft.alerts.includes(minutes) && value !== minutes}
                  >
                    {alertLabel(minutes, draft.allDay)}
                  </option>
                ))}
              </select>
            </Row>
          );
        })}
      </Group>
      {!bookingOnly && (
        <>
          <Group>
            <Row label="顯示為" info="「空閒」的行程不會擋住別人預約你。">
              <Segmented
                label="顯示為"
                value={draft.showAs}
                options={[
                  { value: "BUSY", label: "忙碌" },
                  { value: "FREE", label: "空閒" },
                ]}
                onChange={(value) => set("showAs", value)}
              />
            </Row>
            <Row
              label="公開"
              htmlFor={`${id}-public`}
              info="公開：別人找你約時間時看得到標題與地點（備註、網址不會給別人看）。不公開：別人只看到一塊深色的「忙碌」。"
            >
              <Switch
                id={`${id}-public`}
                checked={draft.isPublic}
                onCheckedChange={(checked) => set("isPublic", checked)}
              />
            </Row>
          </Group>
          <Group>
            <FieldRow
              id={`${id}-url`}
              label="網址（例如會議連結）"
              type="url"
              inputMode="url"
              value={draft.url}
              onChange={(v) => set("url", v)}
              maxLength={2000}
            />
            <div className="px-3.5 py-2">
              <label htmlFor={`${id}-notes`} className="sr-only">
                備註
              </label>
              <textarea
                id={`${id}-notes`}
                value={draft.notes}
                onChange={(e) => set("notes", e.target.value)}
                placeholder="備註"
                maxLength={4000}
                rows={4}
                className="w-full resize-y bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
              />
            </div>
          </Group>
        </>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
      <PanelNavActions
        cancel={<PanelNavButton onClick={onCancel}>取消</PanelNavButton>}
        confirm={
          <PanelNavButton strong type="submit" form={`${id}-form`} disabled={!valid} busy={saving}>
            {event ? "儲存" : "新增"}
          </PanelNavButton>
        }
      />
    </form>
  );
}
