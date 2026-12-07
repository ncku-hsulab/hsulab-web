import { isStandalone } from "@/lib/display-mode";
import { BellRing, ChevronDown, MonitorSmartphone, type LucideIcon } from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@ncku-hsulab/ui/button";
import { PendingIndicator } from "@ncku-hsulab/ui/loading";
import { Row as ListRow } from "@ncku-hsulab/ui/list";
import { Segmented } from "@ncku-hsulab/ui/segmented";
import { StatusText } from "@ncku-hsulab/ui/status-text";
import { cn } from "@/lib/utils";
import { Group } from "@/features/booking/components/form-rows";
import { CalendarFeedSettings } from "@/features/booking/components/calendar-feed-settings";
import { installPlatform, isIosSafari } from "@/features/workspace/lib/install";
import {
  deviceLabel,
  pushSupport,
  subscribePush,
  unsubscribePush,
  type PushSupport,
} from "@/features/notifications/lib/push-client";
import {
  removePushSubscriptionFn,
  savePushSubscriptionFn,
} from "@/features/notifications/server/notifications.functions";
import {
  report,
  type NotificationSettings,
} from "@/features/notifications/hooks/use-notification-settings";

type Platform = "ios" | "android" | "other";

const standalone = () => isStandalone();
/** Not known yet: a small spinner in the state's place, only once it takes 300 ms. */
const reading = <PendingIndicator pending label="正在讀取" />;

/**
 * 個人設定 › 權限授予: what this browser is allowed to do (push, the home-screen app), then
 * the private calendar subscription link, in the same grouped rows as 通知與裝置.
 */
export function PermissionSettings({
  settings,
  thisDevice,
  reload,
}: {
  settings: NotificationSettings | null;
  thisDevice: string | null;
  reload: () => Promise<void>;
}) {
  // Browser capabilities are only known after hydration.
  const [device, setDevice] = useState<{
    support: PushSupport;
    platform: Platform;
    installed: boolean;
    safari: boolean;
    label: string;
  } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the device is only known after hydration
    setDevice({
      support: pushSupport(),
      platform: installPlatform(navigator.userAgent, navigator.maxTouchPoints),
      installed: standalone(),
      safari: isIosSafari(navigator.userAgent),
      label: deviceLabel(),
    });
  }, []);

  return (
    <>
      <Group
        title="這台裝置"
        hint="這裡的設定只對目前這個瀏覽器有效；每台手機或電腦要各自開啟。推播上的「接受」「婉拒」會直接完成；iPhone 不顯示這些按鈕，點通知會打開對應頁面。"
        footer={device?.label}
      >
        <PushRow
          settings={settings}
          thisDevice={thisDevice}
          reload={reload}
          support={device?.support ?? null}
          onRefresh={() =>
            setDevice((current) => current && { ...current, support: pushSupport() })
          }
          onShowGuide={() => setGuideOpen(true)}
        />
        <InstallRow
          device={device}
          open={guideOpen}
          onToggle={() => setGuideOpen((current) => !current)}
        />
      </Group>

      <CalendarFeedSettings />
    </>
  );
}

/** One setting of this device: an icon, its name, its state, and at most one action. */
function DeviceRow({
  icon,
  label,
  state,
  warn,
  action,
}: {
  icon: LucideIcon;
  label: string;
  state: ReactNode;
  warn?: boolean;
  action?: ReactNode;
}) {
  return (
    <ListRow
      icon={icon}
      label={label}
      detail={
        <span aria-live="polite">
          {warn && typeof state === "string" ? (
            <StatusText label={state} tone="warn" wrap />
          ) : (
            state
          )}
        </span>
      }
      trailing={action}
    />
  );
}

function PushRow({
  settings,
  thisDevice,
  reload,
  support,
  onRefresh,
  onShowGuide,
}: {
  settings: NotificationSettings | null;
  thisDevice: string | null;
  reload: () => Promise<void>;
  support: PushSupport | null;
  onRefresh: () => void;
  onShowGuide: () => void;
}) {
  const [working, setWorking] = useState(false);
  const subscribed = Boolean(
    thisDevice && settings?.devices.some((entry) => entry.endpoint === thisDevice),
  );
  const enable = async () => {
    if (!settings?.pushKey) return;
    setWorking(true);
    try {
      const subscription = await subscribePush(settings.pushKey);
      if (!subscription) toast.error("沒有取得通知權限");
      else if (await report(await savePushSubscriptionFn({ data: subscription }), "已開啟推播"))
        await reload();
    } catch {
      toast.error("無法開啟推播，請稍後再試");
    }
    onRefresh();
    setWorking(false);
  };
  const disable = async () => {
    setWorking(true);
    const endpoint = await unsubscribePush().catch(() => null);
    if (endpoint) await removePushSubscriptionFn({ data: { target: endpoint } });
    await reload();
    setWorking(false);
    toast.success("已關閉這台裝置的推播");
  };

  const ready = Boolean(settings?.pushKey) && support === "supported";
  const state =
    !settings || !support
      ? reading
      : !settings.pushKey
        ? "此環境尚未設定推播金鑰"
        : support === "install-first"
          ? "iPhone／iPad 要先安裝成 App，從主畫面開啟後才能開啟（iOS 16.4 以上）"
          : support === "unsupported"
            ? "這個瀏覽器不支援推播，可改用 email"
            : support === "denied"
              ? "通知權限已被封鎖，請到瀏覽器或系統設定允許此網站"
              : subscribed
                ? "已開啟"
                : "未開啟";
  return (
    <DeviceRow
      icon={BellRing}
      label="推播通知"
      state={state}
      warn={support === "denied"}
      action={
        ready ? (
          <Button
            size="sm"
            variant={subscribed ? "outline" : "default"}
            disabled={working}
            onClick={() => void (subscribed ? disable() : enable())}
          >
            {subscribed ? "關閉" : "開啟"}
          </Button>
        ) : settings?.pushKey && support === "install-first" ? (
          <Button size="sm" variant="ghost" onClick={onShowGuide}>
            怎麼安裝
          </Button>
        ) : null
      }
    />
  );
}

const platforms: { value: Platform; label: string }[] = [
  { value: "ios", label: "iPhone／iPad" },
  { value: "android", label: "Android" },
  { value: "other", label: "電腦" },
];

function InstallRow({
  device,
  open,
  onToggle,
}: {
  device: { platform: Platform; installed: boolean; safari: boolean } | null;
  open: boolean;
  onToggle: () => void;
}) {
  const reduced = useReducedMotion();
  const guideId = useId();
  const [shown, setShown] = useState<Platform | null>(null);
  const platform = shown ?? device?.platform ?? "other";
  return (
    <>
      <DeviceRow
        icon={MonitorSmartphone}
        label="安裝成 App"
        state={
          !device ? reading : device.installed ? "正在使用主畫面 App" : "從主畫面開啟，像 App 一樣"
        }
        action={
          device &&
          !device.installed && (
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={open}
              aria-controls={guideId}
              onClick={onToggle}
            >
              安裝步驟
              <ChevronDown
                className={cn("transition-transform", open && "rotate-180")}
                aria-hidden
              />
            </Button>
          )
        }
      />
      <AnimatePresence initial={false}>
        {open && device && !device.installed && (
          <m.li
            id={guideId}
            key="guide"
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 40 }}
            className="overflow-hidden"
          >
            <div className="grid gap-3 px-4 pt-1 pb-4 sm:pl-[3.75rem]">
              <Segmented
                label="裝置類型"
                size="sm"
                value={platform}
                options={platforms}
                onChange={setShown}
              />
              <InstallSteps platform={platform} safari={device.safari} />
            </div>
          </m.li>
        )}
      </AnimatePresence>
    </>
  );
}

function InstallSteps({ platform, safari }: { platform: Platform; safari: boolean }) {
  const steps =
    platform === "ios"
      ? [
          safari ? "點 Safari 下方工具列的「分享」" : "點網址列旁的「分享」",
          "選「加入主畫面」，再按「新增」",
          "之後從主畫面的圖示開啟，就能回到這裡開啟推播",
        ]
      : platform === "android"
        ? [
            "在 Chrome 點右上角的「⋮」選單",
            "選「安裝應用程式」或「加到主畫面」",
            "之後從主畫面的圖示開啟",
          ]
        : [
            "Chrome 或 Edge：按網址列右側的「安裝」圖示",
            "Mac 的 Safari：選單列「檔案」→「加入 Dock」",
            "之後從 Dock、工作列或應用程式清單開啟",
          ];
  return (
    <ol className="grid gap-1.5 text-[14px] leading-relaxed">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-2.5">
          <span
            aria-hidden
            className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-medium tabular-nums"
          >
            {index + 1}
          </span>
          <span className="min-w-0 text-pretty">{step}</span>
        </li>
      ))}
    </ol>
  );
}
