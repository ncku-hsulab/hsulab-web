/*
 * 設定這台裝置: which steps this browser still needs (加入主畫面, 開啟通知), how each one is
 * done here, and what this device remembers about the flow. Pure, so every platform and
 * state can be tested without a browser.
 */

export type Platform = "ios" | "android" | "desktop";
export type Browser = "safari" | "chrome" | "edge" | "firefox" | "samsung" | "other";
export type InAppBrowser = "line" | "facebook" | "instagram" | "messenger" | "wechat";

export type DeviceContext = {
  platform: Platform;
  browser: Browser;
  /** A social app's built-in browser: it can neither install nor receive push. */
  inApp: InAppBrowser | null;
  /** Apple's desktop Safari reports a Mac; iPadOS does too, but with touch points. */
  mac: boolean;
};

/** iPadOS reports a desktop Mac user agent; touch points tell them apart. */
export function devicePlatform(userAgent: string, maxTouchPoints: number): Platform {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1))
    return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "desktop";
}

/** The in-app browsers people reach links from; checked before the engine they wrap. */
export function inAppBrowser(userAgent: string): InAppBrowser | null {
  if (/MicroMessenger/i.test(userAgent)) return "wechat";
  if (/\bLine\//i.test(userAgent)) return "line";
  if (/Instagram/i.test(userAgent)) return "instagram";
  // Messenger identifies as FB_IAB/MESSENGER (Android) or FBAN/MessengerForiOS (iOS).
  if (/FB_IAB\/MESSENGER|MessengerForiOS|FBAN\/Messenger/i.test(userAgent)) return "messenger";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(userAgent)) return "facebook";
  return null;
}

export function browserName(userAgent: string, platform: Platform): Browser {
  if (/Edg(e|A|iOS)?\//.test(userAgent)) return "edge";
  if (/SamsungBrowser\//.test(userAgent)) return "samsung";
  if (/Firefox\/|FxiOS\//.test(userAgent)) return "firefox";
  if (/CriOS\//.test(userAgent)) return "chrome";
  // Every other iOS browser (Google app, Opera…) has no 加入主畫面 of Safari's kind.
  if (platform === "ios")
    return /Safari\//.test(userAgent) && !/GSA\/|OPiOS/.test(userAgent) ? "safari" : "other";
  if (/Chrome\/|Chromium\//.test(userAgent)) return "chrome";
  if (/Safari\//.test(userAgent)) return "safari";
  return "other";
}

export function deviceContext(userAgent: string, maxTouchPoints: number): DeviceContext {
  const platform = devicePlatform(userAgent, maxTouchPoints);
  return {
    platform,
    browser: browserName(userAgent, platform),
    inApp: inAppBrowser(userAgent),
    mac: platform === "desktop" && /Macintosh/.test(userAgent),
  };
}

/**
 * How this browser adds the workspace to the home screen (or Dock, or app list):
 * - "done": it already runs as the installed app;
 * - "prompt": the browser offered its own install sheet (`beforeinstallprompt`): a real 安裝;
 * - "ios-share": Safari's 分享 › 加入主畫面 (other iOS browsers share the same sheet);
 * - "android-menu": Chrome's ⋮ › 安裝應用程式, before (or without) the install event;
 * - "desktop-button": Chrome or Edge's install icon in the address bar;
 * - "mac-dock": Safari on a Mac, 檔案 › 加入 Dock;
 * - "unavailable": nothing to install here (Firefox on a computer), so the step is skipped.
 */
export type InstallMethod =
  | "done"
  | "prompt"
  | "ios-share"
  | "android-menu"
  | "desktop-button"
  | "mac-dock"
  | "unavailable";

export function installMethod(
  context: DeviceContext,
  state: { standalone: boolean; canPrompt: boolean; installed: boolean },
): InstallMethod {
  if (state.standalone || state.installed) return "done";
  if (context.inApp) return "unavailable";
  if (state.canPrompt) return "prompt";
  if (context.platform === "ios") return "ios-share";
  if (context.platform === "android") return "android-menu";
  if (context.browser === "chrome" || context.browser === "edge") return "desktop-button";
  if (context.browser === "safari" && context.mac) return "mac-dock";
  return "unavailable";
}

/** What the browser can do about push right now (see `push-client.ts`). */
export type PushCapability = "supported" | "unsupported" | "install-first" | "denied";

/**
 * Where 開啟通知 stands on this device:
 * - "done": permission granted and this browser's subscription is on the account;
 * - "ask": a tap asks for permission, subscribes and sends a test;
 * - "denied": blocked; show how to allow it again instead of asking;
 * - "install-first": iOS outside the home-screen app;
 * - "unavailable": no push here (no key configured, or the browser has none): skipped.
 */
export type PushStep = "done" | "ask" | "denied" | "install-first" | "unavailable";

export function pushStep(state: {
  capability: PushCapability;
  hasKey: boolean;
  subscribed: boolean;
}): PushStep {
  if (!state.hasKey || state.capability === "unsupported") return "unavailable";
  if (state.capability === "install-first") return "install-first";
  if (state.capability === "denied") return "denied";
  return state.subscribed ? "done" : "ask";
}

export type SetupStep = "install" | "notify";

/**
 * The steps still open on this device, in order. Adding to the home screen counts as done
 * once the member says so (iOS and menu steps cannot be observed from the page). On iOS,
 * notifications only exist in the home-screen app, which keeps its own storage: once the
 * member added it, the browser's part is finished and the app asks for notifications.
 */
export function pendingSteps(state: {
  install: InstallMethod;
  installConfirmed: boolean;
  push: PushStep;
}): SetupStep[] {
  const steps: SetupStep[] = [];
  const installed =
    state.install === "done" || state.install === "unavailable" || state.installConfirmed;
  if (!installed) steps.push("install");
  if (state.push === "ask" || state.push === "denied") steps.push("notify");
  if (state.push === "install-first" && !installed) steps.push("notify");
  return steps;
}

/**
 * 略過 on 加入主畫面 (as in Portal): straight to 開啟通知 when that comes next and this browser
 * can do it. Not on iOS outside the app, where push needs the home-screen app; the step's note
 * already says so.
 */
export function canSkipInstall(steps: SetupStep[], index: number, push: PushStep) {
  return (
    steps[index] === "install" &&
    steps[index + 1] === "notify" &&
    (push === "ask" || push === "denied")
  );
}

/** One line under 加入主畫面 on iOS: push needs the home-screen app there. */
export const iosPushNote = "通知只能從主畫面的 App 收到。";

export type GuideStep = { text: string; visual?: GuideVisual };
/** The small picture beside a step: the control the member looks for. */
export type GuideVisual =
  | "ios-share"
  | "add-home"
  | "android-menu"
  | "android-install"
  | "address-install"
  | "mac-dock"
  | "site-settings"
  | "in-app-menu"
  | "open-browser";

/** 加入主畫面, in the words and controls of this browser. */
export function installGuide(method: InstallMethod, context: DeviceContext): GuideStep[] {
  switch (method) {
    case "ios-share":
      return [
        {
          text: context.browser === "safari" ? "點下方工具列的「分享」" : "點網址列旁的「分享」",
          visual: "ios-share",
        },
        { text: "選「加入主畫面」，再點「新增」", visual: "add-home" },
      ];
    case "android-menu":
      return [
        { text: "點右上角的選單按鈕", visual: "android-menu" },
        { text: "選「安裝應用程式」或「加到主畫面」", visual: "android-install" },
      ];
    case "desktop-button":
      return [
        { text: "點網址列右側的「安裝」圖示", visual: "address-install" },
        { text: "再點「安裝」" },
      ];
    case "mac-dock":
      return [{ text: "選單列「檔案」›「加入 Dock」", visual: "mac-dock" }];
    default:
      return [];
  }
}

/** How to allow notifications again once blocked, for this browser (never asks again). */
export function deniedGuide(context: DeviceContext, standalone: boolean): GuideStep[] {
  if (context.platform === "ios")
    return [{ text: "打開「設定」›「通知」" }, { text: "點「網站管理」，開啟「允許通知」" }];
  if (context.platform === "android" && standalone)
    return [
      { text: "長按主畫面的「網站管理」›「應用程式資訊」" },
      { text: "點「通知」，開啟允許" },
    ];
  if (context.browser === "safari" && context.mac)
    return [
      { text: "Safari 選單 ›「設定」›「網站」›「通知」" },
      { text: "把這個網站改為「允許」" },
    ];
  if (context.browser === "firefox")
    return [
      { text: "點網址列左側的權限圖示", visual: "site-settings" },
      { text: "清除「已封鎖」的通知，再重新整理" },
    ];
  return [
    { text: "點網址列左側的網站設定圖示", visual: "site-settings" },
    { text: "把「通知」改為「允許」，再重新整理" },
  ];
}

/** 用 Safari 開啟 / 用 Chrome 開啟, from a social app's built-in browser. */
export function inAppTitle(context: DeviceContext) {
  return context.platform === "ios" ? "用 Safari 開啟" : "用 Chrome 開啟";
}

export function inAppGuide(context: DeviceContext): GuideStep[] {
  const browser = context.platform === "ios" ? "Safari" : "Chrome";
  const menu = context.inApp === "line" && context.platform === "ios" ? "右下角" : "右上角";
  return [
    { text: `點${menu}的選單或分享按鈕`, visual: "in-app-menu" },
    { text: `選「用瀏覽器開啟」或「在 ${browser} 中開啟」`, visual: "open-browser" },
  ];
}

// What this device remembers. One record per browser (iOS home-screen apps have their own).

export const setupMemoryKey = "hsulab.workspace.device-setup";
export const cardSnooze = 7 * 24 * 60 * 60 * 1000;

export type SetupMemory = {
  /** The full screen appeared once on this device. */
  shown: boolean;
  /** The member said they added it to the home screen. */
  installConfirmed: boolean;
  /** When the home card was dismissed; it stays hidden for seven days. */
  cardDismissedAt: number | null;
};

export const emptySetupMemory: SetupMemory = {
  shown: false,
  installConfirmed: false,
  cardDismissedAt: null,
};

export function parseSetupMemory(raw: unknown): SetupMemory {
  if (!raw || typeof raw !== "object") return emptySetupMemory;
  const value = raw as Record<string, unknown>;
  return {
    shown: value.shown === true,
    installConfirmed: value.installConfirmed === true,
    cardDismissedAt:
      typeof value.cardDismissedAt === "number" && Number.isFinite(value.cardDismissedAt)
        ? value.cardDismissedAt
        : null,
  };
}

/** Storage can be missing or blocked (private modes): that reads as a fresh device. */
export function readSetupMemory(storage: Pick<Storage, "getItem"> | undefined): SetupMemory {
  try {
    return parseSetupMemory(JSON.parse(storage?.getItem(setupMemoryKey) ?? "null"));
  } catch {
    return emptySetupMemory;
  }
}

export function writeSetupMemory(
  storage: Pick<Storage, "setItem"> | undefined,
  memory: SetupMemory,
) {
  try {
    storage?.setItem(setupMemoryKey, JSON.stringify(memory));
  } catch {
    // Without storage the screen may come back next visit; nothing else breaks.
  }
}

/** The full screen: once per device, when something is left and the browser can do it. */
export function showSetupScreen(state: {
  memory: SetupMemory;
  pending: SetupStep[];
  inApp: boolean;
}) {
  return !state.inApp && !state.memory.shown && state.pending.length > 0;
}

/** The home card: until setup is complete, except for seven days after it was dismissed. */
export function showSetupCard(state: {
  memory: SetupMemory;
  pending: SetupStep[];
  inApp: boolean;
  now: number;
}) {
  // Before the screen first appeared, the screen itself is about to open instead.
  if (state.inApp || state.pending.length === 0 || !state.memory.shown) return false;
  const dismissed = state.memory.cardDismissedAt;
  return dismissed === null || state.now - dismissed >= cardSnooze || dismissed > state.now;
}
