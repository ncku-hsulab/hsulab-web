import {
  Bell,
  CalendarClock,
  CalendarOff,
  Clock,
  Copy,
  Link2,
  Plane,
  RefreshCw,
  Smartphone,
  Trash2,
} from "lucide-react";
import { useCallback, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { WeeklyRule } from "@/features/booking/lib/booking-availability";
import {
  addDays,
  addMonths,
  dayKey,
  dayStart,
  startOfWeek,
} from "@/features/booking/lib/calendar-view";
import {
  currentPushEndpoint,
  pushSupport,
  subscribePush,
  unsubscribePush,
} from "@/features/booking/lib/push-client";
import {
  addTimeOffFn,
  getAvailabilitySettingsFn,
  removeExtraSlotFn,
  removeTimeOffFn,
  saveBookingPolicyFn,
  saveWeeklyRulesFn,
} from "@/features/booking/server/availability.functions";
import {
  getCalendarFeedFn,
  getNotificationSettingsFn,
  removePushSubscriptionFn,
  revokeCalendarFeedFn,
  rotateCalendarFeedFn,
  saveNotificationPreferencesFn,
  savePushSubscriptionFn,
} from "@/features/booking/server/notification.functions";
import type { ActionResult } from "@/features/booking/hooks/use-calendar";
import { messages } from "@/features/booking/hooks/use-calendar";
import { useConfirm } from "@/features/workspace/components/confirm";
import { Group, Row, inputClass } from "./form-rows";
import { HoursPainter } from "./hours-painter";
import type { PanelPage } from "./panel";

export type SettingsStep =
  | "settings"
  | "hours"
  | "timeoff"
  | "rules"
  | "extras"
  | "notifications"
  | "subscribe";
type Availability = Awaited<ReturnType<typeof getAvailabilitySettingsFn>>;
type Notifications = Awaited<ReturnType<typeof getNotificationSettingsFn>>;
type Feed = Awaited<ReturnType<typeof getCalendarFeedFn>>;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric", weekday: "short" });

function RootRow({
  icon: Icon,
  label,
  value,
  onOpen,
}: {
  icon: typeof Bell;
  label: string;
  value?: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex min-h-13 w-full items-center gap-3 px-3.5 py-2 text-left text-[14px] transition-colors hover:bg-muted/70"
    >
      <span className="grid size-8 place-items-center rounded-lg bg-background text-foreground">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="flex-1">{label}</span>
      {value && (
        <span className="max-w-[45%] truncate text-[13px] text-muted-foreground">{value}</span>
      )}
      <span
        aria-hidden
        className="text-muted-foreground transition-transform group-hover:translate-x-0.5"
      >
        ›
      </span>
    </button>
  );
}

async function report(result: ActionResult, success: string) {
  if (result.ok) toast.success(success);
  else toast.error(messages[result.error] ?? messages.UNAVAILABLE);
  return result.ok;
}

/** 可約設定、通知與訂閱, as stacked panel pages. */
export function useCalendarSettings({
  push,
  onChanged,
}: {
  push: (step: SettingsStep) => void;
  onChanged: () => void;
}) {
  const id = useId();
  const confirm = useConfirm();
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [notifications, setNotifications] = useState<Notifications | null>(null);
  const [feed, setFeed] = useState<Feed | undefined>(undefined);
  const [rules, setRules] = useState<WeeklyRule[]>([]);
  const [rulesDirty, setRulesDirty] = useState(false);
  const [fullDay, setFullDay] = useState(false);
  const [thisDevice, setThisDevice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState({
    from: dayKey(new Date()),
    to: dayKey(new Date()),
    note: "",
  });

  const loadAvailability = useCallback(async () => {
    const next = await getAvailabilitySettingsFn();
    setAvailability(next);
    setRules(next.rules);
    setRulesDirty(false);
  }, []);
  const loadNotifications = useCallback(async () => {
    setNotifications(await getNotificationSettingsFn());
    setThisDevice(await currentPushEndpoint().catch(() => null));
  }, []);
  const loadFeed = useCallback(async () => setFeed(await getCalendarFeedFn()), []);

  const policy = availability?.policy;
  const savePolicy = async (patch: Partial<NonNullable<typeof policy>>) => {
    if (!policy) return;
    const next = { ...policy, ...patch };
    setAvailability((current) => (current ? { ...current, policy: next } : current));
    if (await report(await saveBookingPolicyFn({ data: next }), "已更新預約規則")) onChanged();
    else void loadAvailability();
  };
  const addTimeOff = async (from: string, to: string, note: string) => {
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
    if (ok) {
      await loadAvailability();
      onChanged();
    }
  };

  const hoursSummary = (() => {
    if (!availability) return "";
    if (!availability.policy.accepting) return "已暫停預約";
    if (!availability.rules.length && !availability.extras.length) return "全天皆可預約";
    const days = new Set(availability.rules.map((rule) => rule.weekday)).size;
    return `每週 ${days} 天`;
  })();
  const today = dayKey(new Date());
  const presets = [
    { label: "今天", from: today, to: today },
    { label: "明天", from: addDays(today, 1), to: addDays(today, 1) },
    { label: "本週剩下", from: today, to: addDays(startOfWeek(today), 6) },
    {
      label: "這個月",
      from: today,
      to: addDays(
        dayKey(new Date(dayStart(today).getFullYear(), dayStart(today).getMonth() + 1, 1)),
        -1,
      ),
    },
    {
      label: "下個月",
      from: dayKey(new Date(dayStart(today).getFullYear(), dayStart(today).getMonth() + 1, 1)),
      to: addDays(
        addMonths(
          dayKey(new Date(dayStart(today).getFullYear(), dayStart(today).getMonth() + 1, 1)),
          1,
        ),
        -1,
      ),
    },
  ];

  const pages: Record<SettingsStep, PanelPage> = {
    settings: {
      key: "settings",
      title: "行事曆設定",
      info: "小技巧：在行事曆上按住空白處並拖曳，可直接新增行程或額外開放時段。",
      content: (
        <div className="grid gap-5 pt-1">
          <Group title="別人怎麼預約你">
            <RootRow
              icon={CalendarClock}
              label="每週可預約時段"
              value={hoursSummary}
              onOpen={() => push("hours")}
            />
            <RootRow
              icon={Plane}
              label="休假與不開放"
              value={availability?.timeOff.length ? `${availability.timeOff.length} 段` : "無"}
              onOpen={() => push("timeoff")}
            />
            <RootRow
              icon={Clock}
              label="預約規則"
              value={policy ? `${policy.durations.join("、")} 分鐘` : ""}
              onOpen={() => push("rules")}
            />
            <RootRow
              icon={CalendarOff}
              label="額外開放時段"
              value={availability?.extras.length ? `${availability.extras.length} 段` : "無"}
              onOpen={() => push("extras")}
            />
          </Group>
          <Group title="通知與同步">
            <RootRow
              icon={Bell}
              label="通知"
              value={
                notifications?.devices.length
                  ? `推播 · ${notifications.devices.length} 台裝置`
                  : "Email"
              }
              onOpen={() => push("notifications")}
            />
            <RootRow
              icon={Link2}
              label="訂閱與匯出"
              value={feed ? "已建立" : "未建立"}
              onOpen={() => push("subscribe")}
            />
          </Group>
        </div>
      ),
    },
    hours: {
      key: "hours",
      title: "每週可預約時段",
      info: "拖曳塗抹開放的時段（例如上班時間）；從已開放的格子開始拖曳則是清除。沒有設定任何時段時，全天都可預約。",
      content: (
        <div className="grid gap-4 pt-1">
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
                onClick={() => {
                  setRules(preset.rules);
                  setRulesDirty(true);
                }}
              >
                {preset.label}
              </Button>
            ))}
            <Button type="button" size="sm" variant="ghost" onClick={() => setFullDay(!fullDay)}>
              {fullDay ? "只看 06–22" : "顯示全天"}
            </Button>
          </div>
          <HoursPainter
            rules={rules}
            fullDay={fullDay}
            onChange={(next) => {
              setRules(next);
              setRulesDirty(true);
            }}
          />
          <Group title="精確時間">
            {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
              const mine = rules.filter((rule) => rule.weekday === weekday);
              return (
                <div
                  key={weekday}
                  className="flex min-h-12 flex-wrap items-center gap-2 px-3.5 py-2 text-[14px]"
                >
                  <span className="w-10 shrink-0">週{"日一二三四五六"[weekday]}</span>
                  {mine.length === 0 && (
                    <span className="text-[13px] text-muted-foreground">不開放</span>
                  )}
                  {mine.map((rule, index) => {
                    const hm = (minutes: number) =>
                      `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
                    const update = (patch: Partial<WeeklyRule>) => {
                      setRules(rules.map((item) => (item === rule ? { ...item, ...patch } : item)));
                      setRulesDirty(true);
                    };
                    const parse = (value: string) => {
                      const [h, m] = value.split(":").map(Number);
                      return Math.round((h! * 60 + m!) / 15) * 15;
                    };
                    return (
                      <span key={index} className="flex items-center gap-1">
                        <input
                          aria-label={`週${"日一二三四五六"[weekday]}開始`}
                          type="time"
                          step={900}
                          value={hm(rule.startMinute)}
                          onChange={(e) => update({ startMinute: parse(e.target.value) })}
                          className={cn(inputClass, "h-8 w-[5.5rem]")}
                        />
                        –
                        <input
                          aria-label={`週${"日一二三四五六"[weekday]}結束`}
                          type="time"
                          step={900}
                          value={hm(rule.endMinute)}
                          onChange={(e) => update({ endMinute: parse(e.target.value) || 1440 })}
                          className={cn(inputClass, "h-8 w-[5.5rem]")}
                        />
                        <button
                          type="button"
                          aria-label="移除這段"
                          onClick={() => {
                            setRules(rules.filter((item) => item !== rule));
                            setRulesDirty(true);
                          }}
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
                      setRules([
                        ...rules,
                        { weekday, startMinute: start, endMinute: Math.min(start + 120, 1440) },
                      ]);
                      setRulesDirty(true);
                    }}
                    className="ml-auto rounded-full px-2 text-[13px] text-primary hover:bg-primary/10"
                  >
                    ＋ 時段
                  </button>
                </div>
              );
            })}
          </Group>
        </div>
      ),
      footer: (
        <Button
          className="w-full"
          disabled={!rulesDirty || busy}
          onClick={async () => {
            setBusy(true);
            const ok = await report(await saveWeeklyRulesFn({ data: { rules } }), "已儲存每週時段");
            setBusy(false);
            if (ok) {
              await loadAvailability();
              onChanged();
            }
          }}
        >
          {rulesDirty ? "儲存每週時段" : "已儲存"}
        </Button>
      ),
    },
    timeoff: {
      key: "timeoff",
      title: "休假與不開放",
      content: (
        <div className="grid gap-4 pt-1">
          <Group title="快速加入" hint="這些日期整天不開放預約，不影響你自己的行程。">
            <div className="flex flex-wrap gap-1.5 p-3">
              {presets.map((preset) => (
                <Button
                  key={preset.label}
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void addTimeOff(preset.from, preset.to, preset.label)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </Group>
          <Group title="自訂日期">
            <Row label="開始" htmlFor={`${id}-off-from`}>
              <input
                id={`${id}-off-from`}
                type="date"
                value={custom.from}
                onChange={(e) =>
                  setCustom({
                    ...custom,
                    from: e.target.value,
                    to: e.target.value > custom.to ? e.target.value : custom.to,
                  })
                }
                className={inputClass}
              />
            </Row>
            <Row label="結束" htmlFor={`${id}-off-to`}>
              <input
                id={`${id}-off-to`}
                type="date"
                min={custom.from}
                value={custom.to}
                onChange={(e) => setCustom({ ...custom, to: e.target.value })}
                className={inputClass}
              />
            </Row>
            <Row label="說明" htmlFor={`${id}-off-note`}>
              <input
                id={`${id}-off-note`}
                value={custom.note}
                maxLength={100}
                placeholder="例如：出國開會"
                onChange={(e) => setCustom({ ...custom, note: e.target.value })}
                className={cn(inputClass, "w-44")}
              />
            </Row>
            <div className="flex justify-end p-2">
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void addTimeOff(custom.from, custom.to, custom.note)}
              >
                加入
              </Button>
            </div>
          </Group>
          <Group title="已設定">
            {!availability?.timeOff.length ? (
              <p className="px-3.5 py-3 text-[13px] text-muted-foreground">沒有休假。</p>
            ) : (
              availability.timeOff.map((item) => (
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
                      if (
                        await report(await removeTimeOffFn({ data: { id: item.id } }), "已移除休假")
                      ) {
                        await loadAvailability();
                        onChanged();
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))
            )}
          </Group>
        </div>
      ),
    },
    rules: {
      key: "rules",
      title: "預約規則",
      content: !policy ? (
        <p className="py-6 text-center text-[13px] text-muted-foreground">讀取中…</p>
      ) : (
        <div className="grid gap-4 pt-1">
          <Group>
            <Row
              label="開放別人預約"
              htmlFor={`${id}-accepting`}
              info="暫停後，別人看不到你的可預約時段；已成立的會議不受影響。"
            >
              <Switch
                id={`${id}-accepting`}
                checked={policy.accepting}
                onCheckedChange={(accepting) => void savePolicy({ accepting })}
              />
            </Row>
          </Group>
          <Group title="會議長度" hint="可多選；多人會議只會出現大家都接受的長度。">
            <div className="flex flex-wrap gap-1.5 p-3">
              {[15, 30, 45, 60, 90, 120].map((minutes) => {
                const on = policy.durations.includes(minutes);
                return (
                  <button
                    key={minutes}
                    type="button"
                    aria-pressed={on}
                    disabled={on && policy.durations.length === 1}
                    onClick={() =>
                      void savePolicy({
                        durations: on
                          ? policy.durations.filter((value) => value !== minutes)
                          : [...policy.durations, minutes].sort((a, b) => a - b),
                      })
                    }
                    className={cn(
                      "h-9 rounded-full px-3.5 text-[13px] ring-1 transition-colors",
                      on
                        ? "bg-primary text-primary-foreground ring-primary"
                        : "ring-border hover:bg-muted",
                    )}
                  >
                    {minutes} 分鐘
                  </button>
                );
              })}
            </div>
          </Group>
          <Group>
            <Row label="前後緩衝" htmlFor={`${id}-buffer`}>
              <select
                id={`${id}-buffer`}
                value={policy.bufferMinutes}
                onChange={(e) => void savePolicy({ bufferMinutes: Number(e.target.value) })}
                className={inputClass}
              >
                {[0, 5, 10, 15, 30, 60].map((value) => (
                  <option key={value} value={value}>
                    {value ? `${value} 分鐘` : "無"}
                  </option>
                ))}
              </select>
            </Row>
            <Row label="最晚提前" htmlFor={`${id}-notice`}>
              <select
                id={`${id}-notice`}
                value={policy.minNoticeMinutes}
                onChange={(e) => void savePolicy({ minNoticeMinutes: Number(e.target.value) })}
                className={inputClass}
              >
                {[
                  [0, "不限"],
                  [60, "1 小時前"],
                  [120, "2 小時前"],
                  [240, "4 小時前"],
                  [1440, "1 天前"],
                  [2880, "2 天前"],
                  [10080, "1 週前"],
                ].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Row>
            <Row label="最遠可約" htmlFor={`${id}-horizon`}>
              <select
                id={`${id}-horizon`}
                value={policy.maxDaysAhead}
                onChange={(e) => void savePolicy({ maxDaysAhead: Number(e.target.value) })}
                className={inputClass}
              >
                {[7, 14, 30, 60, 90, 180, 365].map((value) => (
                  <option key={value} value={value}>
                    {value} 天內
                  </option>
                ))}
              </select>
            </Row>
            <Row label="時區" htmlFor={`${id}-zone`}>
              <select
                id={`${id}-zone`}
                value={policy.timeZone}
                onChange={(e) => void savePolicy({ timeZone: e.target.value })}
                className={cn(inputClass, "max-w-48")}
              >
                {[
                  ...new Set([
                    policy.timeZone,
                    Intl.DateTimeFormat().resolvedOptions().timeZone,
                    "Asia/Taipei",
                    "Asia/Tokyo",
                    "Europe/London",
                    "America/New_York",
                    "America/Los_Angeles",
                    "UTC",
                  ]),
                ].map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </Row>
          </Group>
        </div>
      ),
    },
    extras: {
      key: "extras",
      title: "額外開放時段",
      info: "每週時段以外，臨時多開放的時間。在行事曆上按住並拖曳一段時間，選「設為可預約時段」即可新增。",
      content: (
        <div className="grid gap-4 pt-1">
          <Group>
            {!availability?.extras.length ? (
              <p className="px-3.5 py-3 text-[13px] text-muted-foreground">沒有額外時段。</p>
            ) : (
              availability.extras.map((item) => (
                <div key={item.id} className="flex min-h-12 items-center gap-3 px-3.5 text-[14px]">
                  <span className="flex-1">
                    {day(item.startsAt)}{" "}
                    {new Date(item.startsAt).toLocaleTimeString("zh-TW", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hourCycle: "h23",
                    })}
                    –
                    {new Date(item.endsAt).toLocaleTimeString("zh-TW", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hourCycle: "h23",
                    })}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="移除這個時段"
                    onClick={async () => {
                      if (
                        await report(
                          await removeExtraSlotFn({ data: { id: item.id } }),
                          "已移除時段",
                        )
                      ) {
                        await loadAvailability();
                        onChanged();
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))
            )}
          </Group>
        </div>
      ),
    },
    notifications: {
      key: "notifications",
      title: "通知",
      info: "通知只是提醒；預約的接受、婉拒與取消都以網站上的操作為準。iPhone／iPad 需先加入主畫面並從圖示開啟，才能收到推播。",
      content: !notifications ? (
        <p className="py-6 text-center text-[13px] text-muted-foreground">讀取中…</p>
      ) : (
        <NotificationPage
          settings={notifications}
          thisDevice={thisDevice}
          reload={loadNotifications}
        />
      ),
    },
    subscribe: {
      key: "subscribe",
      title: "訂閱與匯出",
      info: (
        <div className="grid gap-2">
          <p>
            訂閱後，iPhone、Mac 或 Google 日曆會自動同步你已確認的行程（約每 15
            分鐘到數小時更新一次）。待確認的邀請不會出現。
          </p>
          <p>訂閱連結等同密碼，拿到的人都能看到你的行程，請勿公開分享。</p>
          <p>
            單一行程可在它的詳細資料按「加入其他行事曆（.ics）」，那是當下的快照，之後的變更不會自動更新。
          </p>
        </div>
      ),
      content: (
        <div className="grid gap-4 pt-1">
          {feed === undefined ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">讀取中…</p>
          ) : !feed ? (
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const result = await rotateCalendarFeedFn();
                setBusy(false);
                if (result.ok) {
                  toast.success("已建立訂閱連結");
                  await loadFeed();
                } else toast.error(messages.UNAVAILABLE);
              }}
            >
              建立我的訂閱連結
            </Button>
          ) : (
            <FeedActions
              feed={feed}
              busy={busy}
              onRotate={async () => {
                if (
                  !(await confirm("舊的連結會立刻失效，已訂閱的裝置需要重新加入。", {
                    title: "重新產生連結？",
                    confirmLabel: "重新產生",
                    destructive: true,
                  }))
                )
                  return;
                setBusy(true);
                const result = await rotateCalendarFeedFn();
                setBusy(false);
                if (result.ok) {
                  toast.success("已產生新連結");
                  await loadFeed();
                }
              }}
              onRevoke={async () => {
                if (
                  !(await confirm("所有裝置都會停止同步。", {
                    title: "停止訂閱？",
                    confirmLabel: "停止",
                    destructive: true,
                  }))
                )
                  return;
                if (await report(await revokeCalendarFeedFn(), "已停止訂閱")) await loadFeed();
              }}
            />
          )}
        </div>
      ),
    },
  };
  return {
    pages,
    /** Read when the settings open, never on every calendar load. */
    load() {
      void loadAvailability().catch(() => undefined);
      void loadNotifications().catch(() => undefined);
      void loadFeed().catch(() => undefined);
    },
  };
}

function FeedActions({
  feed,
  busy,
  onRotate,
  onRevoke,
}: {
  feed: NonNullable<Feed>;
  busy: boolean;
  onRotate: () => void;
  onRevoke: () => void;
}) {
  if (!feed.path)
    return (
      <div className="grid gap-2 rounded-2xl bg-warning-soft p-4 text-[13px]">
        <p>為了安全，這個連結無法再次顯示。重新產生後即可使用。</p>
        <Button size="sm" disabled={busy} onClick={onRotate}>
          重新產生
        </Button>
      </div>
    );
  const https = `${window.location.origin}${feed.path}`;
  const webcal = https.replace(/^https?:/, "webcal:");
  return (
    <div className="grid gap-3">
      <Group>
        <a
          href={webcal}
          className="flex min-h-13 items-center gap-3 px-3.5 text-[14px] hover:bg-muted/70"
        >
          <Smartphone className="size-4 text-muted-foreground" aria-hidden />
          <span className="flex-1">加入 iPhone／Mac 行事曆</span>
          <span aria-hidden>›</span>
        </a>
        <a
          href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-13 items-center gap-3 px-3.5 text-[14px] hover:bg-muted/70"
        >
          <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
          <span className="flex-1">加入 Google 日曆</span>
          <span aria-hidden>›</span>
        </a>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(https);
              toast.success("已複製訂閱連結");
            } catch {
              toast.error("無法複製，請長按連結手動複製");
            }
          }}
          className="flex min-h-13 w-full items-center gap-3 px-3.5 text-left text-[14px] hover:bg-muted/70"
        >
          <Copy className="size-4 text-muted-foreground" aria-hidden />
          <span className="flex-1">複製連結（Outlook 等其他行事曆）</span>
        </button>
      </Group>
      <p className="px-1 text-[12px] text-muted-foreground">
        {feed.lastReadAt
          ? `最近同步：${new Date(feed.lastReadAt).toLocaleString("zh-TW")}`
          : "還沒有裝置同步過"}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={onRotate}>
          <RefreshCw />
          重新產生連結
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive"
          disabled={busy}
          onClick={onRevoke}
        >
          停止訂閱
        </Button>
      </div>
    </div>
  );
}

function NotificationPage({
  settings,
  thisDevice,
  reload,
}: {
  settings: Notifications;
  thisDevice: string | null;
  reload: () => Promise<void>;
}) {
  const [preferences, setPreferences] = useState(settings.preferences);
  const [working, setWorking] = useState(false);
  const support = pushSupport();
  const subscribed = Boolean(
    thisDevice && settings.devices.some((device) => device.endpoint === thisDevice),
  );
  const save = async (patch: Partial<typeof preferences>) => {
    const next = { ...preferences, ...patch };
    setPreferences(next);
    if (!(await report(await saveNotificationPreferencesFn({ data: next }), "已更新通知設定")))
      setPreferences(preferences);
  };
  const categories = [
    { key: "Requests", label: "預約邀請", hint: "有人邀請你" },
    { key: "Updates", label: "結果與變更", hint: "接受、婉拒、取消、逾期" },
    { key: "Reminders", label: "行程提醒", hint: "依每個行程設定的提醒時間" },
  ] as const;

  return (
    <div className="grid gap-4 pt-1">
      <Group title="這台裝置的推播">
        <div className="grid gap-2 p-3.5 text-[13px] leading-relaxed">
          {!settings.pushKey ? (
            <p className="text-muted-foreground">此環境尚未設定推播金鑰。</p>
          ) : support === "install-first" ? (
            <p>請先把工作區加入主畫面，並從主畫面圖示開啟（iOS 16.4 以上）。</p>
          ) : support === "unsupported" ? (
            <p className="text-muted-foreground">這個瀏覽器不支援推播通知，可改用 email。</p>
          ) : support === "denied" ? (
            <p>通知權限已被封鎖。請到瀏覽器或系統設定允許此網站的通知後再試。</p>
          ) : subscribed ? (
            <div className="flex items-center gap-2">
              <span className="flex-1 text-success">這台裝置已開啟推播。</span>
              <Button
                size="sm"
                variant="outline"
                disabled={working}
                onClick={async () => {
                  setWorking(true);
                  const endpoint = await unsubscribePush().catch(() => null);
                  if (endpoint) await removePushSubscriptionFn({ data: { target: endpoint } });
                  await reload();
                  setWorking(false);
                  toast.success("已關閉這台裝置的推播");
                }}
              >
                關閉
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="flex-1">在這台裝置接收預約與提醒的推播通知。</span>
              <Button
                size="sm"
                disabled={working}
                onClick={async () => {
                  setWorking(true);
                  try {
                    const subscription = await subscribePush(settings.pushKey!);
                    if (!subscription) toast.error("沒有取得通知權限");
                    else if (
                      await report(
                        await savePushSubscriptionFn({ data: subscription }),
                        "已開啟推播",
                      )
                    )
                      await reload();
                  } catch {
                    toast.error("無法開啟推播，請稍後再試");
                  }
                  setWorking(false);
                }}
              >
                開啟推播
              </Button>
            </div>
          )}
        </div>
      </Group>
      <Group
        title="要通知什麼"
        hint={
          settings.email
            ? `Email 寄到 ${settings.email}（由單一入口的驗證信箱同步）。`
            : "尚未取得驗證過的信箱，email 通知會略過。"
        }
      >
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-3.5 pt-2.5 text-[11px] font-semibold text-muted-foreground">
          <span />
          <span className="w-11 text-center">Email</span>
          <span className="w-11 text-center">推播</span>
        </div>
        {categories.map((category) => (
          <div
            key={category.key}
            className="grid min-h-14 grid-cols-[1fr_auto_auto] items-center gap-x-4 px-3.5 text-[14px]"
          >
            <span>
              <span className="block">{category.label}</span>
              <span className="block text-[12px] text-muted-foreground">{category.hint}</span>
            </span>
            <span className="grid w-11 place-items-center">
              <Switch
                aria-label={`${category.label}：Email`}
                checked={preferences[`email${category.key}`]}
                disabled={!settings.emailAvailable}
                onCheckedChange={(checked) => void save({ [`email${category.key}`]: checked })}
              />
            </span>
            <span className="grid w-11 place-items-center">
              <Switch
                aria-label={`${category.label}：推播`}
                checked={preferences[`push${category.key}`]}
                onCheckedChange={(checked) => void save({ [`push${category.key}`]: checked })}
              />
            </span>
          </div>
        ))}
      </Group>
      {settings.devices.length > 0 && (
        <Group title="已開啟推播的裝置">
          {settings.devices.map((device) => (
            <div key={device.id} className="flex min-h-12 items-center gap-3 px-3.5 text-[14px]">
              <Smartphone className="size-4 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {device.label}
                  {device.endpoint === thisDevice ? "（這台）" : ""}
                </span>
                <span className="block text-[12px] text-muted-foreground">
                  {device.lastSuccessAt
                    ? `最近送達 ${new Date(device.lastSuccessAt).toLocaleDateString("zh-TW")}`
                    : `加入於 ${new Date(device.createdAt).toLocaleDateString("zh-TW")}`}
                </span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`移除 ${device.label}`}
                onClick={async () => {
                  if (device.endpoint === thisDevice) await unsubscribePush().catch(() => null);
                  await removePushSubscriptionFn({ data: { target: device.id } });
                  await reload();
                }}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </Group>
      )}
    </div>
  );
}
