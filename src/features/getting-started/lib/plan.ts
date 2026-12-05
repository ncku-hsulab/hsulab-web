/*
 * 開始使用: which items apply to this person on this device, which are done, and when the
 * screen opens by itself or the home card shows. Pure, so every state can be tested.
 */

import type { InstallMethod, PushStep } from "@/features/device-setup/lib/device-setup";

export type ItemId = "photo" | "bio" | "in-app" | "install" | "notify" | "calendar";
export type ItemGroup = "profile" | "device";

/**
 * Why an item cannot be done in this browser:
 * - "in-app": a social app's built-in browser; open the page in Safari or Chrome first;
 * - "install-first": iOS only delivers push to the home-screen app.
 */
export type Blocked = "in-app" | "install-first";

export type SetupItem = { id: ItemId; group: ItemGroup; done: boolean; blocked: Blocked | null };

/** Account facts the server can read. */
export type SetupFacts = {
  /** A profile photo (大頭貼) is uploaded. */
  photo: boolean;
  /** The public introduction has text in either language. */
  bio: boolean;
  /** A calendar app has fetched the member's ICS subscription at least once. */
  calendar: boolean;
};

/** What this device remembers for this account. */
export type SetupMemory = {
  /** 開始使用 opened (by itself or by the person) on this device; it never opens by itself again. */
  shown: boolean;
  /** The person said they added the workspace to the home screen (iOS and menus cannot be seen). */
  installed: boolean;
  /** The home card stays hidden until then (✕ = seven days). */
  cardHiddenUntil: number | null;
  /**
   * The person used 加入行事曆 here. The server only learns of a subscription once a calendar
   * app fetches it, which Google can take hours to do.
   */
  calendarAdded: boolean;
};

export const emptyMemory: SetupMemory = {
  shown: false,
  installed: false,
  cardHiddenUntil: null,
  calendarAdded: false,
};

export const cardSnooze = 7 * 24 * 60 * 60 * 1000;

/** The items of 我的公開頁 and 這台裝置, in their order; items that do not apply are left out. */
export function setupItems(input: {
  inApp: boolean;
  install: InstallMethod;
  push: PushStep;
  memory: SetupMemory;
  facts: SetupFacts;
}): SetupItem[] {
  const { inApp, install, push, memory, facts } = input;
  const items: SetupItem[] = [
    { id: "photo", group: "profile", done: facts.photo, blocked: null },
    { id: "bio", group: "profile", done: facts.bio, blocked: null },
  ];
  // The built-in browser can do neither; its row says how to leave it, and stays first.
  if (inApp) {
    items.push(
      { id: "in-app", group: "device", done: false, blocked: null },
      { id: "install", group: "device", done: false, blocked: "in-app" },
      { id: "notify", group: "device", done: false, blocked: "in-app" },
    );
  } else {
    const installed = install === "done" || memory.installed;
    if (install !== "unavailable")
      items.push({ id: "install", group: "device", done: installed, blocked: null });
    if (push === "ask" || push === "denied" || push === "done")
      items.push({ id: "notify", group: "device", done: push === "done", blocked: null });
    // iOS in Safari: push waits for the home-screen app, which keeps its own storage and asks
    // there. Once the app is added, this browser's part is finished.
    else if (push === "install-first" && !installed)
      items.push({ id: "notify", group: "device", done: false, blocked: "install-first" });
  }
  items.push({
    id: "calendar",
    group: "device",
    done: facts.calendar || memory.calendarAdded,
    blocked: null,
  });
  return items;
}

export function progress(items: readonly SetupItem[]) {
  const done = items.filter((item) => item.done).length;
  return { done, total: items.length, left: items.length - done };
}

/** 開始使用 opens by itself once per device and account, while something is left. */
export function shouldAutoOpen(state: {
  signedIn: boolean;
  memory: SetupMemory;
  items: readonly SetupItem[];
}) {
  return state.signedIn && !state.memory.shown && progress(state.items).left > 0;
}

/** What may be on screen when 開始使用 wants to open by itself. */
export type ScreenActivity = {
  /** A dialog, alert, sheet, menu, popover or ceremony is open. */
  overlay: boolean;
  /** Focus is in an input, a textarea or editable content. */
  editing: boolean;
  /** A sign-in or returnTo hop is being continued. */
  resuming: boolean;
  /** An editor asked for focus mode. */
  focusMode: boolean;
  /** A task tour is running. */
  touring: boolean;
  /** A page is loading. */
  navigating: boolean;
};

/** Idle: nothing else holds the person's attention (it must last 1.2 s before opening). */
export const isIdle = (activity: ScreenActivity) =>
  !activity.overlay &&
  !activity.editing &&
  !activity.resuming &&
  !activity.focusMode &&
  !activity.touring &&
  !activity.navigating;

export const idleDelay = 1200;

/**
 * The home card 「完成設定（剩 N 項）」: once 開始使用 has been shown, while something is
 * left, unless ✕ hid it (seven days) or a tour is running.
 */
export function showCard(state: {
  memory: SetupMemory;
  items: readonly SetupItem[];
  now: number;
  touring: boolean;
}) {
  if (state.touring || !state.memory.shown || progress(state.items).left === 0) return false;
  const until = state.memory.cardHiddenUntil;
  return until === null || state.now >= until;
}

/** The account menu's item. */
export const menuLabel = (left: number) => (left > 0 ? `開始使用 · ${left}` : "開始使用");

// Storage: one record per device (browser) and account.

export const memoryKey = (userId: string) => `hsulab.workspace.getting-started:${userId}`;

export function parseMemory(raw: unknown): SetupMemory {
  if (!raw || typeof raw !== "object") return emptyMemory;
  const value = raw as Record<string, unknown>;
  return {
    shown: value.shown === true,
    installed: value.installed === true,
    cardHiddenUntil:
      typeof value.cardHiddenUntil === "number" && Number.isFinite(value.cardHiddenUntil)
        ? value.cardHiddenUntil
        : null,
    calendarAdded: value.calendarAdded === true,
  };
}

/** Missing or blocked storage (private modes) reads as a fresh device. */
export function readMemory(storage: Pick<Storage, "getItem"> | undefined, userId: string) {
  try {
    return parseMemory(JSON.parse(storage?.getItem(memoryKey(userId)) ?? "null"));
  } catch {
    return emptyMemory;
  }
}

export function writeMemory(
  storage: Pick<Storage, "setItem"> | undefined,
  userId: string,
  memory: SetupMemory,
) {
  try {
    storage?.setItem(memoryKey(userId), JSON.stringify(memory));
  } catch {
    // Without storage 開始使用 may open again next visit; nothing else breaks.
  }
}
