import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isStandalone } from "@/lib/display-mode";
import { currentPushEndpoint, subscribePush } from "@/features/notifications/lib/push-client";
import {
  getNotificationSettingsFn,
  savePushSubscriptionFn,
  sendTestPushFn,
} from "@/features/notifications/server/notifications.functions";
import {
  deviceContext,
  installMethod,
  pendingSteps,
  pushStep,
  readSetupMemory,
  writeSetupMemory,
  type DeviceContext,
  type PushCapability,
  type SetupMemory,
} from "@/features/device-setup/lib/device-setup";

/** Chromium's install event; not in the DOM typings. */
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/**
 * Development only: `localStorage["hsulab.dev.device"] = '{"userAgent": "…", "standalone": true}'`
 * makes this flow see another device (an iPhone, LINE's browser, the home-screen app), then
 * reload. Production builds never read it.
 */
const devOverrideKey = "hsulab.dev.device";
type DevOverride = { userAgent?: string; maxTouchPoints?: number; standalone?: boolean };
function devOverride(): DevOverride {
  if (!import.meta.env.DEV) return {};
  try {
    const value = JSON.parse(window.localStorage.getItem(devOverrideKey) ?? "null");
    return value && typeof value === "object" ? (value as DevOverride) : {};
  } catch {
    return {};
  }
}

type Device = {
  context: DeviceContext;
  standalone: boolean;
  capability: PushCapability;
};

function readDevice(): Device {
  const override = devOverride();
  const context = deviceContext(
    override.userAgent ?? navigator.userAgent,
    override.maxTouchPoints ?? navigator.maxTouchPoints,
  );
  const standalone = override.standalone ?? isStandalone();
  return { context, standalone, capability: capability(context, standalone) };
}

function capability(context: DeviceContext, standalone: boolean): PushCapability {
  if (context.inApp) return "unsupported";
  if (context.platform === "ios" && !standalone) return "install-first";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return "unsupported";
  return Notification.permission === "denied" ? "denied" : "supported";
}

function storage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export type EnableResult = "sent" | "saved" | "denied" | "dismissed" | "failed";

/**
 * This device's setup state: what the browser is and can do, what the member's account knows
 * about this browser's push subscription, and the flow's memory. Everything is read after
 * hydration (`ready`); the server is asked only when push could be on.
 */
export function useDeviceSetup({ enabled }: { enabled: boolean }) {
  const [device, setDevice] = useState<Device | null>(null);
  const [memory, setMemory] = useState<SetupMemory | null>(null);
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [push, setPush] = useState<{ key: string | null; subscribed: boolean } | null>(null);
  const [now, setNow] = useState(0);
  const deviceIdRef = useRef<string | null>(null);

  const refreshPush = useCallback(async () => {
    try {
      const [settings, endpoint] = await Promise.all([
        getNotificationSettingsFn(),
        currentPushEndpoint().catch(() => null),
      ]);
      const mine = endpoint ? settings.devices.find((entry) => entry.endpoint === endpoint) : null;
      deviceIdRef.current = mine?.id ?? null;
      setPush({ key: settings.pushKey, subscribed: Boolean(mine) });
    } catch {
      // Unknown: treated as nothing to do, rather than a screen that cannot finish.
      setPush({ key: null, subscribed: false });
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const next = readDevice();
    // oxlint-disable-next-line react/set-state-in-effect -- the device is only known after hydration
    setDevice(next);
    setMemory(readSetupMemory(storage()));
    setNow(Date.now());
    if (next.capability === "supported" || next.capability === "denied") void refreshPush();
    else setPush({ key: null, subscribed: false });

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    // Coming back from the browser's or the system's settings may have changed the permission.
    const recheck = () => {
      if (document.visibilityState !== "visible") return;
      setDevice((current) => {
        if (!current) return current;
        const capabilityNow = capability(current.context, current.standalone);
        return capabilityNow === current.capability
          ? current
          : { ...current, capability: capabilityNow };
      });
    };
    let status: PermissionStatus | null = null;
    navigator.permissions
      ?.query({ name: "notifications" })
      .then((result) => {
        status = result;
        result.addEventListener("change", recheck);
      })
      .catch(() => undefined);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("focus", recheck);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("focus", recheck);
      status?.removeEventListener("change", recheck);
    };
  }, [enabled, refreshPush]);

  const remember = useCallback((change: Partial<SetupMemory>) => {
    setNow(Date.now());
    setMemory((current) => {
      const next = { ...(current ?? readSetupMemory(storage())), ...change };
      writeSetupMemory(storage(), next);
      return next;
    });
  }, []);

  const derived = useMemo(() => {
    if (!device || !memory || !push) return null;
    const install = installMethod(device.context, {
      standalone: device.standalone,
      canPrompt: deferred !== null,
      installed,
    });
    const notify = pushStep({
      capability: device.capability,
      hasKey: Boolean(push.key),
      subscribed: push.subscribed,
    });
    return {
      install,
      notify,
      pending: pendingSteps({ install, installConfirmed: memory.installConfirmed, push: notify }),
    };
  }, [device, memory, push, deferred, installed]);

  /** The browser's own install sheet; resolves true when the member installed. */
  const promptInstall = useCallback(async () => {
    if (!deferred) return false;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === "accepted") setInstalled(true);
    return outcome === "accepted";
  }, [deferred]);

  /**
   * From the member's tap: ask for permission, subscribe this browser with the existing push
   * code, save it on the account, then send a test notification.
   */
  const enableNotifications = useCallback(async (): Promise<EnableResult> => {
    if (!push?.key) return "failed";
    try {
      const subscription = await subscribePush(push.key);
      if (!subscription) {
        const denied = "Notification" in window && Notification.permission === "denied";
        setDevice(
          (current) =>
            current && { ...current, capability: capability(current.context, current.standalone) },
        );
        return denied ? "denied" : "dismissed";
      }
      const saved = await savePushSubscriptionFn({ data: subscription });
      if (!saved.ok) return "failed";
      await refreshPush();
      const id = deviceIdRef.current;
      if (!id) return "saved";
      const tested = await sendTestPushFn({ data: { id } });
      return tested.ok ? "sent" : "saved";
    } catch {
      return "failed";
    }
  }, [push, refreshPush]);

  return {
    ready: derived !== null,
    context: device?.context ?? null,
    standalone: device?.standalone ?? false,
    memory: memory ?? null,
    now,
    install: derived?.install ?? null,
    notify: derived?.notify ?? null,
    pending: derived?.pending ?? [],
    remember,
    promptInstall,
    enableNotifications,
  };
}

export type DeviceSetup = ReturnType<typeof useDeviceSetup>;
