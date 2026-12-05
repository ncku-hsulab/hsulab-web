import assert from "node:assert/strict";
import test from "node:test";
import {
  cardSnooze,
  emptyMemory,
  idleDelay,
  isIdle,
  memoryKey,
  menuLabel,
  progress,
  readMemory,
  setupItems,
  shouldAutoOpen,
  showCard,
  writeMemory,
} from "../src/features/getting-started/lib/plan.ts";

const nothing = { photo: false, bio: false, calendar: false };
const base = {
  inApp: false,
  install: "desktop-button",
  push: "ask",
  memory: emptyMemory,
  facts: nothing,
};
const ids = (items) => items.map((item) => item.id);
const doneIds = (items) => items.filter((item) => item.done).map((item) => item.id);

test("a desktop browser lists the public page, then 加入主畫面, 通知 and 行事曆", () => {
  const items = setupItems(base);
  assert.deepEqual(ids(items), ["photo", "bio", "install", "notify", "calendar"]);
  assert.deepEqual(
    items.map((item) => item.group),
    ["profile", "profile", "device", "device", "device"],
  );
  assert.deepEqual(progress(items), { done: 0, total: 5, left: 5 });
});

test("items that cannot apply here are left out", () => {
  // Firefox on a computer: nothing to install; no push key: no notifications.
  assert.deepEqual(ids(setupItems({ ...base, install: "unavailable", push: "unavailable" })), [
    "photo",
    "bio",
    "calendar",
  ]);
  // iOS Safari: notifications wait for the home-screen app, shown as not yet possible…
  const ios = setupItems({ ...base, install: "ios-share", push: "install-first" });
  assert.deepEqual(ids(ios), ["photo", "bio", "install", "notify", "calendar"]);
  assert.equal(ios.find((item) => item.id === "notify").blocked, "install-first");
  // …and once the app is added, this browser's part is finished.
  const added = setupItems({
    ...base,
    install: "ios-share",
    push: "install-first",
    memory: { ...emptyMemory, installed: true },
  });
  assert.deepEqual(ids(added), ["photo", "bio", "install", "calendar"]);
  assert.deepEqual(doneIds(added), ["install"]);
});

test("in a social app's browser its row comes first in 這台裝置, the others wait for Safari", () => {
  const items = setupItems({ ...base, inApp: true, install: "unavailable", push: "unavailable" });
  assert.deepEqual(ids(items), ["photo", "bio", "in-app", "install", "notify", "calendar"]);
  const device = items.filter((item) => item.group === "device");
  assert.equal(device[0].id, "in-app");
  assert.deepEqual(
    items.filter((item) => item.blocked === "in-app").map((item) => item.id),
    ["install", "notify"],
  );
  assert.equal(progress(items).left, 6);
});

test("done comes from the server, the browser and this device's memory", () => {
  const items = setupItems({
    ...base,
    install: "done",
    push: "done",
    facts: { photo: true, bio: true, calendar: false },
  });
  assert.deepEqual(doneIds(items), ["photo", "bio", "install", "notify"]);
  assert.deepEqual(progress(items), { done: 4, total: 5, left: 1 });
  // A blocked notification is still to do (its row explains how to allow it again).
  assert.deepEqual(doneIds(setupItems({ ...base, push: "denied" })), []);
  // The calendar: fetched by a calendar app, or 加入行事曆 used on this device.
  assert.deepEqual(doneIds(setupItems({ ...base, facts: { ...nothing, calendar: true } })), [
    "calendar",
  ]);
  assert.deepEqual(
    doneIds(setupItems({ ...base, memory: { ...emptyMemory, calendarAdded: true } })),
    ["calendar"],
  );
  // 已加入 said on this device counts for install.
  assert.deepEqual(doneIds(setupItems({ ...base, memory: { ...emptyMemory, installed: true } })), [
    "install",
  ]);
});

test("開始使用 opens by itself once per device and account, only while something is left", () => {
  const items = setupItems(base);
  assert.equal(shouldAutoOpen({ signedIn: true, memory: emptyMemory, items }), true);
  assert.equal(shouldAutoOpen({ signedIn: false, memory: emptyMemory, items }), false);
  assert.equal(
    shouldAutoOpen({ signedIn: true, memory: { ...emptyMemory, shown: true }, items }),
    false,
  );
  const all = setupItems({
    ...base,
    install: "done",
    push: "done",
    facts: { photo: true, bio: true, calendar: true },
  });
  assert.equal(progress(all).left, 0);
  assert.equal(shouldAutoOpen({ signedIn: true, memory: emptyMemory, items: all }), false);
});

test("it waits for an idle screen", () => {
  const calm = {
    overlay: false,
    editing: false,
    resuming: false,
    focusMode: false,
    touring: false,
    navigating: false,
  };
  assert.equal(isIdle(calm), true);
  for (const key of Object.keys(calm)) assert.equal(isIdle({ ...calm, [key]: true }), false, key);
  assert.equal(idleDelay, 1200);
});

test("the home card follows 稍後, hides for seven days with ✕ and during tours", () => {
  const items = setupItems(base);
  const now = Date.UTC(2026, 11, 6);
  const shown = { ...emptyMemory, shown: true };
  assert.equal(showCard({ memory: shown, items, now, touring: false }), true);
  // Before 開始使用 was ever shown, it opens by itself instead.
  assert.equal(showCard({ memory: emptyMemory, items, now, touring: false }), false);
  assert.equal(showCard({ memory: shown, items, now, touring: true }), false);
  const hidden = { ...shown, cardHiddenUntil: now + cardSnooze };
  assert.equal(showCard({ memory: hidden, items, now, touring: false }), false);
  assert.equal(showCard({ memory: hidden, items, now: now + cardSnooze, touring: false }), true);
  const all = setupItems({
    ...base,
    install: "done",
    push: "done",
    facts: { photo: true, bio: true, calendar: true },
  });
  assert.equal(showCard({ memory: shown, items: all, now, touring: false }), false);
});

test("the account menu shows what is left", () => {
  assert.equal(menuLabel(3), "開始使用 · 3");
  assert.equal(menuLabel(0), "開始使用");
});

test("memory is per account and survives malformed or blocked storage", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.equal(memoryKey("m1"), "hsulab.workspace.getting-started:m1");
  assert.deepEqual(readMemory(storage, "m1"), emptyMemory);
  const saved = { shown: true, installed: true, cardHiddenUntil: 5, calendarAdded: false };
  writeMemory(storage, "m1", saved);
  assert.deepEqual(readMemory(storage, "m1"), saved);
  // Another account on the same device starts fresh.
  assert.deepEqual(readMemory(storage, "m2"), emptyMemory);
  values.set(memoryKey("m1"), "{not json");
  assert.deepEqual(readMemory(storage, "m1"), emptyMemory);
  values.set(memoryKey("m1"), JSON.stringify({ shown: "yes", cardHiddenUntil: "soon" }));
  assert.deepEqual(readMemory(storage, "m1"), emptyMemory);
  const blocked = {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("SecurityError");
    },
  };
  assert.deepEqual(readMemory(blocked, "m1"), emptyMemory);
  assert.doesNotThrow(() => writeMemory(blocked, "m1", emptyMemory));
});
