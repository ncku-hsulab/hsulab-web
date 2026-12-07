import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@ncku-hsulab/ui/button";
import { Row as ListRow, ToggleRow } from "@ncku-hsulab/ui/list";
import { PageState } from "@ncku-hsulab/ui/loading";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { SwipeRow } from "@ncku-hsulab/ui/swipe-row";
import { cn } from "@/lib/utils";
import type { WeeklyRule } from "@/features/booking/lib/booking-availability";
import {
  addDays,
  addMonths,
  alertLabel,
  dayKey,
  dayStart,
  startOfWeek,
} from "@/features/booking/lib/calendar-view";
import {
  addTimeOffFn,
  getAvailabilitySettingsFn,
  removeTimeOffFn,
  saveBookingPolicyFn,
  saveCalendarPreferencesFn,
  saveCalendarSharingFn,
  saveWeeklyRulesFn,
} from "@/features/booking/server/availability.functions";
import { messages, type ActionResult } from "@/features/booking/hooks/use-calendar";
import { Group, ItemRow, Row, inputClass } from "./form-rows";
import { HoursPainter } from "./hours-painter";
import { DocLink } from "@/features/docs/doc-link";

type Availability = Awaited<ReturnType<typeof getAvailabilitySettingsFn>>;

const timedAlerts = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
const lengths = [15, 30, 45, 60, 90, 120, 180, 240];
const zonesFor = (current: string) => [
  ...new Set([
    current,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    "Asia/Taipei",
    "Asia/Tokyo",
    "Europe/London",
    "America/New_York",
    "America/Los_Angeles",
    "UTC",
  ]),
];
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric", weekday: "short" });
const lengthLabel = (minutes: number) =>
  minutes < 60
    ? `${minutes} 分鐘`
    : minutes % 60
      ? `${Math.floor(minutes / 60)} 小時 ${minutes % 60} 分`
      : `${minutes / 60} 小時`;

async function report(result: ActionResult, success: string) {
  if (result.ok) toast.success(success);
  else toast.error(messages[result.error] ?? messages.UNAVAILABLE);
  return result.ok;
}

/**
 * 個人設定 › 行事曆偏好: time zone, week start, default meeting length and alert, and the
 * hours others can book (working hours and time off), which used to live in the calendar's
 * settings sheet. Each change saves as it is made; weekly hours save with one button.
 */
export function CalendarPreferences() {
  const id = useId();
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setAvailability(await getAvailabilitySettingsFn());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    let live = true;
    getAvailabilitySettingsFn()
      .then((next) => live && setAvailability(next))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  const skeleton = <ListSkeleton variant="value" rows={4} />;
  if (!availability)
    return (
      <PageState
        status={failed ? "error" : "loading"}
        skeleton={skeleton}
        message="暫時讀不到行事曆設定。"
        onRetry={() => void load()}
      />
    );

  const { policy, preferences } = availability;
  const savePolicy = async (patch: Partial<typeof policy>) => {
    const next = { ...policy, ...patch };
    setAvailability({ ...availability, policy: next });
    if (!(await report(await saveBookingPolicyFn({ data: next }), "已更新"))) void load();
  };
  const savePreferences = async (patch: Partial<typeof preferences>) => {
    const next = { ...preferences, ...patch };
    setAvailability({ ...availability, preferences: next });
    if (!(await report(await saveCalendarPreferencesFn({ data: next }), "已更新"))) void load();
  };

  const saveSharing = async (shareCalendar: boolean) => {
    setAvailability({ ...availability, shareCalendar });
    if (!(await report(await saveCalendarSharingFn({ data: { shareCalendar } }), "已更新")))
      void load();
  };

  // The same PageState as while loading: a placeholder that did show stays its minimum.
  return (
    <PageState status="ready" skeleton={skeleton}>
      <Group title="顯示與預設" hint="行事曆的時區，以及新行程預先選好的值。">
        <Row label="時區" htmlFor={`${id}-zone`} info="行事曆、提醒與工作時間都以這個時區顯示。">
          <select
            id={`${id}-zone`}
            value={policy.timeZone}
            onChange={(event) => void savePolicy({ timeZone: event.target.value })}
            className={cn(inputClass, "max-w-48")}
          >
            {zonesFor(policy.timeZone).map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </Row>
        <Row label="一週起始日">
          <Segmented
            label="一週起始日"
            size="sm"
            value={String(preferences.weekStart)}
            options={[
              { value: "1", label: "週一" },
              { value: "0", label: "週日" },
            ]}
            onChange={(value) => void savePreferences({ weekStart: value === "0" ? 0 : 1 })}
          />
        </Row>
        <Row label="預設會議長度" htmlFor={`${id}-length`}>
          <select
            id={`${id}-length`}
            value={preferences.defaultMeetingMinutes}
            onChange={(event) =>
              void savePreferences({ defaultMeetingMinutes: Number(event.target.value) })
            }
            className={inputClass}
          >
            {[...new Set([...lengths, preferences.defaultMeetingMinutes])]
              .sort((a, b) => a - b)
              .map((minutes) => (
                <option key={minutes} value={minutes}>
                  {lengthLabel(minutes)}
                </option>
              ))}
          </select>
        </Row>
        <Row
          label="預設提醒"
          htmlFor={`${id}-alert`}
          info="新增非全天行程時預先選好的提醒；每個行程仍可各自調整。"
        >
          <select
            id={`${id}-alert`}
            value={preferences.defaultAlertMinutes ?? "none"}
            onChange={(event) =>
              void savePreferences({
                defaultAlertMinutes:
                  event.target.value === "none" ? null : Number(event.target.value),
              })
            }
            className={inputClass}
          >
            <option value="none">無</option>
            {timedAlerts.map((minutes) => (
              <option key={minutes} value={minutes}>
                {alertLabel(minutes, false)}
              </option>
            ))}
          </select>
        </Row>
      </Group>

      <Group
        title="成員行事曆"
        footer={
          availability.shareCalendar
            ? "不公開的行程只顯示為「忙碌」。"
            : "成員行事曆不會顯示你的行程。"
        }
      >
        <ToggleRow
          label="讓成員查看我的行事曆"
          info={
            <>
              公開的行程顯示標題、時間與地點；不公開的只顯示為「忙碌」；標為「空閒」的不顯示。備註與連結永遠不給別人看。關閉後，別人找你約時間時仍會看到你哪些時段忙碌。{" "}
              <DocLink topic="booking" section="availability" variant="info" />
            </>
          }
          checked={availability.shareCalendar}
          onChange={(shareCalendar) => void saveSharing(shareCalendar)}
        />
      </Group>

      <Group
        title="可被預約的時段"
        tour="settings-hours"
        hint="別人找你約時間時，工作時間以外和休假會反灰提醒；對方仍可約，由你決定接不接受。"
        footer={policy.accepting ? undefined : "目前不開放別人約你；已成立的會議不受影響。"}
      >
        <ToggleRow
          label="開放別人約我"
          info="關閉後，別人無法向你送出邀請；已成立的會議不受影響。"
          checked={policy.accepting}
          onChange={(accepting) => void savePolicy({ accepting })}
        />
      </Group>
      <WorkingHours rules={availability.rules} onSaved={load} />
      <TimeOff timeOff={availability.timeOff} onChanged={load} />
    </PageState>
  );
}

const hm = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const parse = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return Math.round(((h ?? 0) * 60 + (m ?? 0)) / 15) * 15;
};

/** Paint the weekly hours, or type them exactly; saved together with one button. */
function WorkingHours({
  rules: saved,
  onSaved,
}: {
  rules: WeeklyRule[];
  onSaved: () => Promise<void>;
}) {
  const [rules, setRules] = useState(saved);
  const [dirty, setDirty] = useState(false);
  const [fullDay, setFullDay] = useState(false);
  const [busy, setBusy] = useState(false);
  const change = (next: WeeklyRule[]) => {
    setRules(next);
    setDirty(true);
  };
  return (
    <Group
      title="工作時間"
      hint="拖曳塗抹工作的時段；在已塗的時段內拖曳或點一下會清除，拖到空白處則是延伸。沒有設定時視為全天。"
    >
      <ItemRow className="grid gap-3 py-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            {
              label: "平日 9–17",
              rules: [1, 2, 3, 4, 5].map((weekday) => ({
                weekday,
                startMinute: 540,
                endMinute: 1020,
              })),
            },
            {
              label: "平日 9–12、13–17",
              rules: [1, 2, 3, 4, 5].flatMap((weekday) => [
                { weekday, startMinute: 540, endMinute: 720 },
                { weekday, startMinute: 780, endMinute: 1020 },
              ]),
            },
            { label: "清除", rules: [] },
          ].map((preset) => (
            <Button
              key={preset.label}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => change(preset.rules)}
            >
              {preset.label}
            </Button>
          ))}
          <Button type="button" size="sm" variant="ghost" onClick={() => setFullDay(!fullDay)}>
            {fullDay ? "只看 06–22" : "顯示全天"}
          </Button>
        </div>
        <HoursPainter rules={rules} fullDay={fullDay} onChange={change} />
      </ItemRow>
      {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
        const mine = rules.filter((rule) => rule.weekday === weekday);
        const name = `週${"日一二三四五六"[weekday]}`;
        return (
          <ItemRow
            key={weekday}
            className="flex min-h-12 flex-wrap items-center gap-2 py-2 text-[15px]"
          >
            <span className="w-10 shrink-0">{name}</span>
            {mine.length === 0 && <span className="text-[13px] text-muted-foreground">不開放</span>}
            {mine.map((rule, index) => {
              const update = (patch: Partial<WeeklyRule>) =>
                change(rules.map((item) => (item === rule ? { ...item, ...patch } : item)));
              return (
                <span key={index} className="flex items-center gap-1">
                  <input
                    aria-label={`${name}開始`}
                    type="time"
                    step={900}
                    value={hm(rule.startMinute)}
                    onChange={(event) => update({ startMinute: parse(event.target.value) })}
                    className={cn(inputClass, "h-8 w-[5.5rem]")}
                  />
                  –
                  <input
                    aria-label={`${name}結束`}
                    type="time"
                    step={900}
                    value={hm(rule.endMinute)}
                    onChange={(event) => update({ endMinute: parse(event.target.value) || 1440 })}
                    className={cn(inputClass, "h-8 w-[5.5rem]")}
                  />
                  <button
                    type="button"
                    aria-label="移除這段"
                    onClick={() => change(rules.filter((item) => item !== rule))}
                    className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    ×
                  </button>
                </span>
              );
            })}
            <button
              type="button"
              onClick={() => {
                const lastEnd = mine.at(-1)?.endMinute ?? 480;
                const start = Math.min(lastEnd + 60, 1380);
                change([
                  ...rules,
                  { weekday, startMinute: start, endMinute: Math.min(start + 120, 1440) },
                ]);
              }}
              className="ml-auto rounded-full px-2 text-[13px] text-primary hover:bg-primary/10"
            >
              ＋ 時段
            </button>
          </ItemRow>
        );
      })}
      {(dirty || busy) && (
        <ItemRow>
          <Button
            className="w-full"
            pending={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await report(
                await saveWeeklyRulesFn({ data: { rules } }),
                "已儲存每週時段",
              );
              setBusy(false);
              if (ok) {
                setDirty(false);
                await onSaved();
              }
            }}
          >
            儲存每週時段
          </Button>
        </ItemRow>
      )}
    </Group>
  );
}

function TimeOff({
  timeOff,
  onChanged,
}: {
  timeOff: Availability["timeOff"];
  onChanged: () => Promise<void>;
}) {
  const id = useId();
  const [adding, setAdding] = useState<string | null>(null);
  const today = dayKey(new Date());
  const [custom, setCustom] = useState({ from: today, to: today, note: "" });
  const monthStart = dayKey(
    new Date(dayStart(today).getFullYear(), dayStart(today).getMonth() + 1, 1),
  );
  const presets = [
    { label: "今天", from: today, to: today },
    { label: "明天", from: addDays(today, 1), to: addDays(today, 1) },
    { label: "本週剩下", from: today, to: addDays(startOfWeek(today), 6) },
    { label: "這個月", from: today, to: addDays(monthStart, -1) },
    { label: "下個月", from: monthStart, to: addDays(addMonths(monthStart, 1), -1) },
  ];
  const add = async (key: string, from: string, to: string, note: string) => {
    if (adding) return;
    setAdding(key);
    const ok = await report(
      await addTimeOffFn({
        data: {
          startsAt: dayStart(from).toISOString(),
          endsAt: dayStart(addDays(to, 1)).toISOString(),
          note: note || null,
        },
      }),
      "已加入休假",
    );
    setAdding(null);
    if (ok) await onChanged();
  };
  return (
    <>
      <Group
        title="休假"
        hint="別人約時間時會看到你休假，仍可提出邀請，由你決定接不接受；不影響你自己的行程。"
      >
        <ItemRow className="flex flex-wrap gap-1.5 py-3">
          {presets.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant="outline"
              pending={adding === preset.label}
              aria-disabled={(adding !== null && adding !== preset.label) || undefined}
              onClick={() => void add(preset.label, preset.from, preset.to, preset.label)}
            >
              {preset.label}
            </Button>
          ))}
        </ItemRow>
        <Row label="開始" htmlFor={`${id}-from`}>
          <input
            id={`${id}-from`}
            type="date"
            value={custom.from}
            onChange={(event) =>
              setCustom({
                ...custom,
                from: event.target.value,
                to: event.target.value > custom.to ? event.target.value : custom.to,
              })
            }
            className={inputClass}
          />
        </Row>
        <Row label="結束" htmlFor={`${id}-to`}>
          <input
            id={`${id}-to`}
            type="date"
            min={custom.from}
            value={custom.to}
            onChange={(event) => setCustom({ ...custom, to: event.target.value })}
            className={inputClass}
          />
        </Row>
        <Row label="說明" htmlFor={`${id}-note`}>
          <input
            id={`${id}-note`}
            value={custom.note}
            maxLength={100}
            placeholder="例如：出國開會"
            onChange={(event) => setCustom({ ...custom, note: event.target.value })}
            className={cn(inputClass, "w-44")}
          />
        </Row>
        <ItemRow className="flex justify-end py-2">
          <Button
            size="sm"
            pending={adding === "custom"}
            aria-disabled={(adding !== null && adding !== "custom") || undefined}
            onClick={() => void add("custom", custom.from, custom.to, custom.note)}
          >
            加入
          </Button>
        </ItemRow>
      </Group>
      {timeOff.length > 0 && (
        <Group title="已設定的休假">
          {timeOff.map((item) => {
            const range = `${day(item.startsAt)} – ${day(new Date(new Date(item.endsAt).getTime() - 1).toISOString())}`;
            return (
              <SwipeRow
                key={item.id}
                name={`休假 ${range}`}
                onDelete={async () => {
                  if (await report(await removeTimeOffFn({ data: { id: item.id } }), "已移除休假"))
                    await onChanged();
                }}
              >
                <ListRow as="div" label={range} detail={item.note ?? undefined} />
              </SwipeRow>
            );
          })}
        </Group>
      )}
    </>
  );
}
