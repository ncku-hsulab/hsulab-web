import { BellRing, Check, Pencil, Smartphone, Trash2, X } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { Group, Row, inputClass } from "@/features/booking/components/form-rows";
import { useConfirm } from "@/features/workspace/components/confirm";
import { unsubscribePush } from "@/features/notifications/lib/push-client";
import {
  removePushSubscriptionFn,
  renamePushSubscriptionFn,
  saveNotificationPreferenceFn,
  saveQuietHoursFn,
  sendTestPushFn,
} from "@/features/notifications/server/notifications.functions";
import {
  report,
  type NotificationSettings,
} from "@/features/notifications/hooks/use-notification-settings";

type Channel = "inbox" | "email" | "push";
const columns: { channel: Channel; label: string }[] = [
  { channel: "inbox", label: "站內" },
  { channel: "email", label: "Email" },
  { channel: "push", label: "推播" },
];

const hm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const minutesOf = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return (Math.round(((h ?? 0) * 60 + (m ?? 0)) / 15) * 15) % 1440;
};

/** 個人設定 › 通知與裝置: category × channel switches, quiet hours and push devices. */
export function NotificationSettingsPanel({
  settings,
  thisDevice,
  onChange,
  reload,
}: {
  settings: NotificationSettings;
  thisDevice: string | null;
  onChange: (next: NotificationSettings) => void;
  reload: () => Promise<void>;
}) {
  const id = useId();
  const setCell = async (category: string, channel: Channel, enabled: boolean) => {
    const previous = settings;
    onChange({
      ...settings,
      matrix: settings.matrix.map((row) =>
        row.category === category
          ? { ...row, channels: { ...row.channels, [channel]: enabled } }
          : row,
      ),
    });
    const ok = await report(
      await saveNotificationPreferenceFn({ data: { category, channel, enabled } }),
    );
    if (!ok) onChange(previous);
  };
  const quiet = settings.quietHours;
  const saveQuiet = async (next: NotificationSettings["quietHours"]) => {
    const previous = settings;
    onChange({ ...settings, quietHours: next });
    if (
      !(await report(await saveQuietHoursFn({ data: next }), next ? undefined : "已關閉勿擾時段"))
    )
      onChange(previous);
  };

  return (
    <div className="grid gap-7">
      <Group
        title="要通知什麼"
        hint={
          <>
            <p>站內通知出現在行事曆的「動態」。關掉某一類的三個管道，就不會再收到那一類。</p>
            <p className="mt-1">
              {settings.email
                ? `Email 寄到 ${settings.email}（由單一入口的驗證信箱同步）。`
                : "尚未取得驗證過的信箱，email 通知會略過。"}
            </p>
          </>
        }
      >
        <div
          aria-hidden
          className="grid grid-cols-[minmax(0,1fr)_repeat(3,2.75rem)] items-center gap-x-2 px-3.5 pt-2.5 text-[11px] font-semibold text-muted-foreground sm:gap-x-4"
        >
          <span />
          {columns.map((column) => (
            <span key={column.channel} className="text-center">
              {column.label}
            </span>
          ))}
        </div>
        {settings.matrix.map((row) => (
          <div
            key={row.category}
            className="grid min-h-14 grid-cols-[minmax(0,1fr)_repeat(3,2.75rem)] items-center gap-x-2 px-3.5 py-1.5 text-[14px] sm:gap-x-4"
          >
            <span className="min-w-0">
              <span className="block">{row.label}</span>
              <span className="block text-[12px] text-muted-foreground">{row.hint}</span>
            </span>
            {columns.map((column) => (
              <span key={column.channel} className="grid place-items-center">
                <Switch
                  aria-label={`${row.label}：${column.label}`}
                  checked={row.channels[column.channel]}
                  disabled={column.channel === "email" && !settings.emailAvailable}
                  onCheckedChange={(checked) => void setCell(row.category, column.channel, checked)}
                />
              </span>
            ))}
          </div>
        ))}
      </Group>

      <Group title="勿擾時段">
        <Row label="開啟勿擾" htmlFor={`${id}-quiet`}>
          <Switch
            id={`${id}-quiet`}
            checked={Boolean(quiet)}
            onCheckedChange={(on) =>
              void saveQuiet(
                on
                  ? {
                      start: 22 * 60,
                      end: 7 * 60,
                      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Taipei",
                    }
                  : null,
              )
            }
          />
        </Row>
        {quiet && (
          <>
            <Row label="開始" htmlFor={`${id}-quiet-start`}>
              <input
                id={`${id}-quiet-start`}
                type="time"
                step={900}
                value={hm(quiet.start)}
                onChange={(event) => {
                  const start = minutesOf(event.target.value);
                  if (start !== quiet.end) void saveQuiet({ ...quiet, start });
                }}
                className={cn(inputClass, "w-28")}
              />
            </Row>
            <Row label="結束" htmlFor={`${id}-quiet-end`}>
              <input
                id={`${id}-quiet-end`}
                type="time"
                step={900}
                value={hm(quiet.end)}
                onChange={(event) => {
                  const end = minutesOf(event.target.value);
                  if (end !== quiet.start) void saveQuiet({ ...quiet, end });
                }}
                className={cn(inputClass, "w-28")}
              />
            </Row>
            <p className="px-3.5 py-2.5 text-[12px] text-muted-foreground">
              時區：{quiet.timeZone}
            </p>
          </>
        )}
        <p className="px-3.5 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
          只延後推播：勿擾時段內的推播會在時段結束後送出，不會遺失。Email
          照常寄出，站內動態也照常更新。
        </p>
      </Group>

      <Devices settings={settings} thisDevice={thisDevice} reload={reload} />
    </div>
  );
}

function Devices({
  settings,
  thisDevice,
  reload,
}: {
  settings: NotificationSettings;
  thisDevice: string | null;
  reload: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <Group
      title="推播裝置"
      hint="每個開啟推播的瀏覽器或主畫面 App 是一台裝置。這台裝置的推播在「權限授予」開啟或關閉。"
    >
      {settings.devices.length === 0 ? (
        <p className="px-3.5 py-3.5 text-[13px] text-muted-foreground">還沒有裝置開啟推播。</p>
      ) : (
        settings.devices.map((device) => {
          const mine = device.endpoint === thisDevice;
          return (
            <div
              key={device.id}
              className="flex min-h-14 items-center gap-2 px-3.5 py-1.5 text-[14px]"
            >
              <Smartphone className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {editing?.id === device.id ? (
                <form
                  className="flex min-w-0 flex-1 items-center gap-1"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setBusy(device.id);
                    const ok = await report(
                      await renamePushSubscriptionFn({ data: editing }),
                      "已重新命名",
                    );
                    setBusy(null);
                    if (ok) {
                      setEditing(null);
                      await reload();
                    }
                  }}
                >
                  <input
                    aria-label="裝置名稱"
                    value={editing.label}
                    maxLength={100}
                    onChange={(event) => setEditing({ ...editing, label: event.target.value })}
                    className={cn(inputClass, "min-w-0 flex-1")}
                  />
                  <Button
                    type="submit"
                    size="icon"
                    variant="ghost"
                    aria-label="儲存名稱"
                    disabled={busy === device.id}
                  >
                    <Check />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="取消"
                    onClick={() => setEditing(null)}
                  >
                    <X />
                  </Button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {device.label}
                      {mine ? "（這台）" : ""}
                    </span>
                    <span
                      className={cn(
                        "block text-[12px]",
                        device.failing ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {device.failing
                        ? "最近送達失敗"
                        : device.lastSuccessAt
                          ? `最近送達 ${new Date(device.lastSuccessAt).toLocaleDateString("zh-TW")}`
                          : `加入於 ${new Date(device.createdAt).toLocaleDateString("zh-TW")}`}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`送測試通知到 ${device.label}`}
                    disabled={busy === device.id || !settings.pushKey}
                    onClick={async () => {
                      setBusy(device.id);
                      const ok = await report(
                        await sendTestPushFn({ data: { id: device.id } }),
                        "已送出測試通知",
                      );
                      setBusy(null);
                      if (!ok) await reload();
                    }}
                  >
                    <BellRing />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`重新命名 ${device.label}`}
                    onClick={() => setEditing({ id: device.id, label: device.label })}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`移除 ${device.label}`}
                    disabled={busy === device.id}
                    onClick={async () => {
                      if (
                        !(await confirm("這台裝置之後不會再收到推播；之後可以再開啟。", {
                          title: `移除「${device.label}」？`,
                          confirmLabel: "移除",
                          destructive: true,
                        }))
                      )
                        return;
                      setBusy(device.id);
                      if (mine) await unsubscribePush().catch(() => null);
                      await report(
                        await removePushSubscriptionFn({ data: { target: device.id } }),
                        "已移除裝置",
                      );
                      setBusy(null);
                      await reload();
                    }}
                  >
                    <Trash2 />
                  </Button>
                </>
              )}
            </div>
          );
        })
      )}
    </Group>
  );
}
