import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@ncku-hsulab/ui/button";
import { Switch } from "@ncku-hsulab/ui/switch";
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
import { Segmented } from "@/features/workspace/components/segmented";
import { Group, Row, SettingsBlock, inputClass } from "./form-rows";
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

  if (!availability)
    return failed ? (
      <div className="grid place-items-center gap-3 py-12 text-center">
        <p className="text-[13px] text-muted-foreground">暫時讀不到行事曆設定。</p>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          重試
        </Button>
      </div>
    ) : (
      <div className="grid gap-3" aria-busy="true" aria-label="讀取中">
        {[0, 1].map((index) => (
          <div key={index} className="h-32 animate-pulse rounded-2xl bg-muted/60" />
        ))}
      </div>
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

  return (
    <div className="grid gap-9">
      <SettingsBlock title="顯示與預設" summary="行事曆的時區，以及新行程預先選好的值。">
        <Group>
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
      </SettingsBlock>

      <SettingsBlock
        title="成員行事曆"
        summary={
          availability.shareCalendar
            ? "實驗室成員看得到你公開的行程；不公開的只顯示為「忙碌」。"
            : "成員行事曆不會顯示你的行程。"
        }
      >
        <Group>
          <Row
            label="讓實驗室成員查看我的行事曆"
            htmlFor={`${id}-share`}
            info={
              <>
                公開的行程顯示標題、時間與地點；不公開的只顯示為「忙碌」；標為「空閒」的不顯示。備註與連結永遠不給別人看。關閉後，別人找你約時間時仍會看到你哪些時段忙碌。{" "}
                <DocLink topic="booking" section="availability" variant="info" />
              </>
            }
          >
            <Switch
              id={`${id}-share`}
              checked={availability.shareCalendar}
              onCheckedChange={(shareCalendar) => void saveSharing(shareCalendar)}
            />
          </Row>
        </Group>
      </SettingsBlock>

      <SettingsBlock
        title="可被預約的時段"
        tour="settings-hours"
        summary={
          policy.accepting
            ? "別人找你約時間時，工作時間以外和休假會反灰提醒；對方仍可約，由你決定接不接受。"
            : "目前不開放別人約你；已成立的會議不受影響。"
        }
      >
        <Group>
          <Row
            label="開放別人約我"
            htmlFor={`${id}-accepting`}
            info="關閉後，別人無法向你送出邀請；已成立的會議不受影響。"
          >
            <Switch
              id={`${id}-accepting`}
              checked={policy.accepting}
              onCheckedChange={(accepting) => void savePolicy({ accepting })}
            />
          </Row>
        </Group>
        <WorkingHours rules={availability.rules} onSaved={load} />
        <TimeOff timeOff={availability.timeOff} onChanged={load} />
      </SettingsBlock>
    </div>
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
      <div className="grid gap-3 p-3">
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
      </div>
      {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
        const mine = rules.filter((rule) => rule.weekday === weekday);
        const name = `週${"日一二三四五六"[weekday]}`;
        return (
          <div
            key={weekday}
            className="flex min-h-12 flex-wrap items-center gap-2 px-3.5 py-2 text-[14px]"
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
          </div>
        );
      })}
      {(dirty || busy) && (
        <div className="p-3">
          <Button
            className="w-full"
            disabled={busy}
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
            {busy ? "儲存中…" : "儲存每週時段"}
          </Button>
        </div>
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
  const [busy, setBusy] = useState(false);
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
  const add = async (from: string, to: string, note: string) => {
    setBusy(true);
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
    setBusy(false);
    if (ok) await onChanged();
  };
  return (
    <>
      <Group
        title="休假"
        hint="別人約時間時會看到你休假，仍可提出邀請，由你決定接不接受；不影響你自己的行程。"
      >
        <div className="flex flex-wrap gap-1.5 p-3">
          {presets.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void add(preset.from, preset.to, preset.label)}
            >
              {preset.label}
            </Button>
          ))}
        </div>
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
        <div className="flex justify-end p-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={() => void add(custom.from, custom.to, custom.note)}
          >
            加入
          </Button>
        </div>
      </Group>
      {timeOff.length > 0 && (
        <Group title="已設定的休假">
          {timeOff.map((item) => (
            <div key={item.id} className="flex min-h-12 items-center gap-3 px-3.5 text-[14px]">
              <span className="min-w-0 flex-1">
                <span className="block">
                  {day(item.startsAt)} –{" "}
                  {day(new Date(new Date(item.endsAt).getTime() - 1).toISOString())}
                </span>
                {item.note && (
                  <span className="block text-[12px] text-muted-foreground">{item.note}</span>
                )}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="移除這段休假"
                onClick={async () => {
                  if (await report(await removeTimeOffFn({ data: { id: item.id } }), "已移除休假"))
                    await onChanged();
                }}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </Group>
      )}
    </>
  );
}
