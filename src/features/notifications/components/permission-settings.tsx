import { Share, SquarePlus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Group } from "@/features/booking/components/form-rows";
import { CalendarFeedSettings } from "@/features/booking/components/calendar-feed-settings";
import { installPlatform } from "@/features/workspace/lib/install";
import {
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

const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * 個人設定 › 權限授予: this browser's push permission, installing the workspace as an app
 * (iPhone needs it for push) and the private calendar subscription link.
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
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [device, setDevice] = useState<{
    platform: "ios" | "android" | "other";
    installed: boolean;
  } | null>(null);
  const [working, setWorking] = useState(false);
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the device is only known after hydration
    setSupport(pushSupport());
    setDevice({
      platform: installPlatform(navigator.userAgent, navigator.maxTouchPoints),
      installed: standalone(),
    });
  }, []);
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
    setSupport(pushSupport());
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

  const pushLine = !settings
    ? "讀取中…"
    : !settings.pushKey
      ? "此環境尚未設定推播金鑰。"
      : support === "install-first"
        ? "iPhone／iPad 要先把工作區加入主畫面，並從主畫面圖示開啟（iOS 16.4 以上）。"
        : support === "unsupported"
          ? "這個瀏覽器不支援推播通知，可改用 email。"
          : support === "denied"
            ? "通知權限已被封鎖。請到瀏覽器或系統設定允許此網站的通知後再試。"
            : subscribed
              ? "這台裝置已開啟推播。"
              : "尚未在這台裝置開啟推播。";

  return (
    <div className="grid gap-7">
      <Group title="這台裝置的推播">
        <div className="flex flex-wrap items-center gap-3 p-3.5 text-[13px] leading-relaxed">
          <p
            aria-live="polite"
            className={subscribed ? "min-w-0 flex-1 text-success" : "min-w-0 flex-1"}
          >
            {pushLine}
          </p>
          {settings?.pushKey && support === "supported" && (
            <Button
              size="sm"
              variant={subscribed ? "outline" : "default"}
              disabled={working}
              onClick={() => void (subscribed ? disable() : enable())}
            >
              {subscribed ? "關閉" : "開啟推播"}
            </Button>
          )}
        </div>
        <p className="px-3.5 py-2.5 text-[12px] text-muted-foreground">
          推播上的「接受」「婉拒」會直接完成；iPhone 不顯示這些按鈕，點通知會打開對應頁面。
        </p>
      </Group>

      <Group title="安裝成 App">
        <div className="grid gap-2 p-3.5 text-[13px] leading-relaxed">
          {!device ? (
            <p className="text-muted-foreground">讀取中…</p>
          ) : device.installed ? (
            <p className="text-success">正在使用主畫面 App。</p>
          ) : device.platform === "ios" ? (
            <ol className="grid gap-1.5">
              <li className="flex items-center gap-2">
                <Share className="size-4 shrink-0" aria-hidden />
                點瀏覽器的「分享」
              </li>
              <li className="flex items-center gap-2">
                <SquarePlus className="size-4 shrink-0" aria-hidden />
                選「加入主畫面」，之後從主畫面圖示開啟
              </li>
            </ol>
          ) : device.platform === "android" ? (
            <p>在 Chrome 選單選「安裝應用程式」或「加到主畫面」，之後從主畫面開啟。</p>
          ) : (
            <p>在 Chrome 或 Edge 的網址列按「安裝」圖示，即可把工作區當成 App 開啟。</p>
          )}
        </div>
      </Group>

      <CalendarFeedSettings />
    </div>
  );
}
