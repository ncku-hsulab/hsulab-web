/*
 * This device, for 開始使用: what the browser is, whether it can add the workspace to the
 * home screen and receive push, and how each is done here. Pure, so every platform and state
 * can be tested without a browser.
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

const inAppNames: Record<InAppBrowser, string> = {
  line: "LINE",
  facebook: "Facebook",
  instagram: "Instagram",
  messenger: "Messenger",
  wechat: "WeChat",
};

/** The social app whose built-in browser this is, as people call it. */
export const inAppName = (inApp: InAppBrowser) => inAppNames[inApp];
