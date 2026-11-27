import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { currentPushEndpoint } from "@/features/notifications/lib/push-client";
import { getNotificationSettingsFn } from "@/features/notifications/server/notifications.functions";

export type NotificationSettings = Awaited<ReturnType<typeof getNotificationSettingsFn>>;
export type SaveResult = { ok: true } | { ok: false; error: string };

const errors: Record<string, string> = {
  FORBIDDEN: "登入已失效，請重新登入。",
  INVALID: "請確認輸入的內容。",
  NOT_FOUND: "這台裝置已不在清單上，請重新整理。",
  RATE_LIMIT: "操作太頻繁，請稍候再試。",
  UNAVAILABLE: "暫時無法完成，請稍後再試。",
};

export async function report(result: SaveResult, success?: string) {
  if (result.ok) {
    if (success) toast.success(success);
  } else toast.error(errors[result.error] ?? errors.UNAVAILABLE);
  return result.ok;
}

/** The member's notification settings and which subscription (if any) is this browser's. */
export function useNotificationSettings() {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [thisDevice, setThisDevice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setSettings(await getNotificationSettingsFn());
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setThisDevice(await currentPushEndpoint().catch(() => null));
  }, []);
  useEffect(() => {
    let live = true;
    getNotificationSettingsFn()
      .then((next) => live && setSettings(next))
      .catch(() => live && setFailed(true));
    currentPushEndpoint()
      .then((endpoint) => live && setThisDevice(endpoint))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return { settings, setSettings, thisDevice, failed, reload };
}
