import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";

// Run: mise exec -- node --import tsx --test test/ui-controls.test.mjs
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://example.org",
  pretendToBeVisual: true,
});
// jsdom has no layout engine; stub the geometry Radix Select touches when opening.
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
dom.window.HTMLElement.prototype.releasePointerCapture = () => {};
dom.window.matchMedia = (media) => ({
  media,
  matches: false,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
});
const globals = [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "Element",
  "Node",
  "HTMLInputElement",
  "HTMLFormElement",
  "HTMLSelectElement",
  "HTMLButtonElement",
  "DocumentFragment",
  "KeyboardEvent",
  "PointerEvent",
  "MouseEvent",
  "DOMRect",
  "SVGElement",
  "Event",
  "CustomEvent",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "IS_REACT_ACT_ENVIRONMENT",
];
const previous = new Map(
  globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const key of globals) {
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value:
      key === "IS_REACT_ACT_ENVIRONMENT"
        ? true
        : ["getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"].includes(key)
          ? dom.window[key].bind(dom.window)
          : dom.window[key],
  });
}
after(() => {
  dom.window.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});
const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith("/features/content/server/content-admin.functions.ts"))
      return {
        format: "module",
        shortCircuit: true,
        source: `
        export const contentDeletionCalls = [];
        export async function getDraftDeletion({data}) { return { ok: true, impact: { title: data.id, version: 4, impactKey: "content-key", counts: { incoming: 1, navigation: 1, translations: 1, slugHistory: 2, publicationHistory: 2 } } }; }
        export async function changeAdminContent({data}) { contentDeletionCalls.push(data); return { ok: true }; }
      `,
      };
    if (url.endsWith("/features/publications/server/publication-admin.functions.ts"))
      return {
        format: "module",
        shortCircuit: true,
        source: `
        export const deletionCalls = [];
        export async function getPublicationDeletion() { return { ok: true, impact: { title: "Local publication", version: 9, impactKey: "preview-key", counts: { referencingPosts: 2, authors: 2, incoming: 1, publishedState: 1, navigation: 0 } } }; }
        export async function changePublication({data}) { deletionCalls.push(data); return { ok: true }; }
      `,
      };
    if (url.endsWith(".module.css"))
      return { format: "module", source: "export default {}", shortCircuit: true };
    return nextLoad(url, context);
  },
});
const { ConfirmationProvider, useConfirm } =
  await import("../src/features/workspace/components/confirm.tsx");
const { DraftDeletion } = await import("../src/features/content/components/draft-deletion.tsx");
const { contentDeletionCalls } =
  await import("../src/features/content/server/content-admin.functions.ts");
const { DropdownMenuItem } = await import("@ncku-hsulab/ui/dropdown-menu");
const { NavMoreMenu } = await import("@ncku-hsulab/ui/nav-actions");
const { DeletionWizard } = await import("../src/features/workspace/components/deletion-wizard.tsx");
const { PublicationDeletion } =
  await import("../src/features/publications/components/publication-deletion.tsx");
const { deletionCalls } =
  await import("../src/features/publications/server/publication-admin.functions.ts");
hooks.deregister();
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

const plan = (overrides = {}) => ({
  title: "Local member",
  version: 7,
  removed: ["成員檔案與個人頁", "3 則通知"],
  changed: ["1 筆成果的作者改為純文字"],
  kept: ["操作紀錄"],
  ...overrides,
});
const buttonIn = (root, label) =>
  [...root.querySelectorAll("button")].find((entry) => entry.textContent.includes(label));
const dialogButton = (label) => buttonIn(document.querySelector("[role=alertdialog]"), label);
async function waitFor(check, message = "condition") {
  for (let tries = 0; tries < 150; tries++) {
    const value = check();
    if (value) return value;
    await act(async () => new Promise((done) => setTimeout(done, 20)));
  }
  assert.fail(`timed out waiting for ${message}`);
}
const dialogText = () => document.querySelector("[role=alertdialog]")?.textContent ?? "";
async function key(element, type) {
  await act(async () =>
    element.dispatchEvent(new KeyboardEvent(type, { key: " ", bubbles: true, cancelable: true })),
  );
}
/** Holds the confirm button with the keyboard for the full second. */
async function hold(element) {
  await key(element, "keydown");
  await act(async () => new Promise((done) => setTimeout(done, 1100)));
  await key(element, "keyup");
}

test("publication deletion lists its consequences and executes only after a full hold", async (t) => {
  let completed = false;
  await mount(
    t,
    h(PublicationDeletion, {
      id: "local-publication-id",
      onComplete: () => {
        completed = true;
      },
    }),
  );
  await openMenu();
  await click(document.querySelector("[role=menuitem]"));
  await waitFor(() => /中英文內容/.test(dialogText()), "impact");
  const text = dialogText();
  assert.match(text, /一起刪除/);
  assert.match(text, /2 篇文章不再連到這筆成果/);
  assert.match(text, /連結會失效/);
  assert.match(text, /目前已公開/);
  assert.doesNotMatch(text, /preview-key|版本 9/);
  assert.equal(document.querySelector("[role=alertdialog] button:disabled"), null);
  await click(dialogButton("繼續刪除"));
  const confirm = await waitFor(() => dialogButton("按住刪除"), "hold button");
  await key(confirm, "keydown");
  await key(confirm, "keyup");
  await waitFor(() => /要按住到填滿/.test(dialogText()), "hold hint");
  assert.deepEqual(deletionCalls, [], "a tap does not delete");
  await hold(dialogButton("按住刪除"));
  await waitFor(() => deletionCalls.length === 1, "execution");
  assert.deepEqual(deletionCalls, [
    { action: "delete", id: "local-publication-id", version: 9, impactKey: "preview-key" },
  ]);
  await waitFor(() => completed, "completion");
  // The review shows that it is done for a moment, then closes.
  await waitFor(() => !document.querySelector("[role=alertdialog]"), "the review to close");
});

test("a listed member can be hidden instead, and a changed impact is reviewed again", async (t) => {
  const calls = [];
  let loads = 0;
  await mount(
    t,
    h(DeletionWizard, {
      triggerLabel: "刪除成員…",
      load: async () => {
        loads++;
        return {
          ok: true,
          plan: plan({ alternative: { label: "改為不公開", summary: "只從公開名錄隱藏" } }),
        };
      },
      execute: async (action, current) => {
        calls.push([action, current.version]);
        return { ok: calls.length > 1 };
      },
      onComplete() {},
    }),
  );
  await click(buttonIn(document, "刪除成員…"));
  await waitFor(() => /會一起更新/.test(dialogText()), "impact");
  assert.match(dialogText(), /作者改為純文字/);
  await click(dialogButton("改為不公開"));
  await waitFor(() => /改為不公開？/.test(dialogText()), "hide confirm");
  await click(dialogButton("改為不公開"));
  await waitFor(() => /其他操作變更/.test(dialogText()), "refreshed impact");
  assert.equal(loads, 2);
  await click(dialogButton("改為不公開"));
  await waitFor(() => /改為不公開？/.test(dialogText()), "hide confirm");
  await click(dialogButton("改為不公開"));
  await waitFor(() => calls.length === 2 && !document.querySelector("[role=alertdialog]"), "done");
  assert.deepEqual(calls, [
    ["hide", 7],
    ["hide", 7],
  ]);
});

test("draft and publication editor triggers use the same compact pill action without a card menu", async (t) => {
  for (const [Component, props] of [
    [DraftDeletion, { kind: "page" }],
    [PublicationDeletion, {}],
  ]) {
    await t.test(Component.name, async (t) => {
      const host = await mount(
        t,
        h(Component, { ...props, id: "local-header-id", menu: false, onComplete() {} }),
      );
      const trigger = host.querySelector("button");
      assert.equal(trigger.textContent, "刪除…");
      assert.equal(trigger.disabled, false);
      assert.equal(trigger.dataset.variant, "ghost");
      assert.equal(trigger.dataset.size, "sm");
      assert.ok(trigger.classList.contains("rounded-full"));
      assert.equal(host.querySelector("[data-slot=dropdown-menu-trigger]"), null);
      await click(trigger);
      await click(await waitFor(() => dialogButton("取消"), "cancel"));
    });
  }
});

test("one card menu selects a language and content deletion keeps the preview stamp", async (t) => {
  await mount(
    t,
    h(
      NavMoreMenu,
      { label: "文章的選項" },
      ...["中文", "English"].map((language) =>
        h(DraftDeletion, {
          key: language,
          kind: "blog",
          id: language,
          menu: false,
          trigger: h(
            DropdownMenuItem,
            { variant: "destructive", onSelect: (event) => event.preventDefault() },
            `刪除${language}…`,
          ),
          onComplete() {},
        }),
      ),
    ),
  );
  assert.equal(document.querySelectorAll("[data-slot=dropdown-menu-trigger]").length, 1);
  await openMenu();
  await click(
    [...document.querySelectorAll("[role=menuitem]")].find(
      (entry) => entry.textContent === "刪除English…",
    ),
  );
  await waitFor(() => /網站導覽/.test(dialogText()), "impact");
  assert.match(dialogText(), /刪除「English」/);
  assert.match(dialogText(), /1 個其他語言版本/);
  assert.match(dialogText(), /2 個舊網址的轉址/);
  assert.doesNotMatch(dialogText(), /版本 4|slugHistory|publicationHistory/);
  await click(dialogButton("繼續刪除"));
  await hold(await waitFor(() => dialogButton("按住刪除"), "hold button"));
  await waitFor(() => contentDeletionCalls.length === 1, "execution");
  assert.deepEqual(contentDeletionCalls, [
    { action: "delete", kind: "blog", id: "English", version: 4, impactKey: "content-key" },
  ]);
});

test("an impact that cannot be read opens nothing and deletes nothing", async (t) => {
  let resolve;
  await mount(
    t,
    h(DeletionWizard, {
      load: () =>
        new Promise((done) => {
          resolve = done;
        }),
      execute: async () => assert.fail("an unread impact must not execute"),
      onComplete() {},
    }),
  );
  await click(buttonIn(document, "刪除…"));
  assert.equal(document.querySelector("[role=alertdialog]"), null, "nothing opens while reading");
  await act(async () => resolve({ ok: false }));
  await act(async () => new Promise((done) => setTimeout(done, 50)));
  assert.equal(document.querySelector("[role=alertdialog]"), null);
});

async function openMenu() {
  const trigger = document.querySelector("[data-slot=dropdown-menu-trigger]");
  await act(async () =>
    trigger.dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true, button: 0, ctrlKey: false }),
    ),
  );
}

async function mount(t, element) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  t.after(async () => {
    await act(async () => root.unmount());
    host.remove();
  });
  await act(async () => root.render(element));
  return host;
}
async function click(element) {
  assert.ok(element, "interaction target exists");
  await act(async () => element.click());
}

test("confirmation resolves cancel false without mutation and accept true exactly once", async (t) => {
  let pending;
  let mutations = 0;
  function Action() {
    const confirm = useConfirm();
    return h(
      "button",
      {
        onClick() {
          pending = confirm("Delete this draft?").then((accepted) => {
            if (accepted) mutations++;
            return accepted;
          });
        },
      },
      "Delete draft",
    );
  }
  const host = await mount(t, h(ConfirmationProvider, null, h(Action)));
  for (const [label, expected] of [
    ["取消", false],
    ["確認", true],
  ]) {
    await click(host.querySelector("button"));
    const dialog = document.querySelector('[role="alertdialog"]');
    assert.ok(dialog);
    assert.match(dialog.textContent, /Delete this draft\?/);
    assert.equal(mutations, 0, "opening a confirmation must not mutate");
    await click(
      [...dialog.querySelectorAll("button")].find((button) => button.textContent === label),
    );
    assert.equal(await pending, expected);
    assert.equal(mutations, expected ? 1 : 0);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 250)));
    assert.equal(document.querySelector('[role="alertdialog"]') === null, true);
  }
});

test("calendar selections preserve fifteen-minute drags and one-hour held taps", async (t) => {
  const { TimeGrid } = await import("../src/features/booking/components/time-grid.tsx");
  const selected = [];
  const host = await mount(
    t,
    h(TimeGrid, {
      slotMinutes: 15,
      days: ["2026-10-10"],
      items: [],
      now: new Date("2026-10-09T00:00:00Z"),
      onOpen() {},
      onCreate: (range) => selected.push(range),
    }),
  );
  const column = host.querySelector(".select-none");
  assert.ok(column);
  column.getBoundingClientRect = () => ({ top: 0, height: 1152 });
  column.setPointerCapture = () => {};
  async function pointer(type, pointerType, clientY = 675) {
    const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: 10, clientY });
    Object.defineProperties(event, {
      pointerType: { value: pointerType },
      pointerId: { value: 1 },
    });
    await act(async () => column.dispatchEvent(event));
  }
  const minutes = () => (selected.at(-1).endsAt - selected.at(-1).startsAt) / 60_000;
  await pointer("pointerdown", "mouse");
  await pointer("pointermove", "mouse", 680);
  await pointer("pointerup", "mouse", 680);
  assert.equal(minutes(), 15, "dragging within one quarter-hour must not become an hour");
  await pointer("pointerdown", "touch");
  await act(async () => new Promise((resolve) => setTimeout(resolve, 340)));
  await pointer("pointerup", "touch");
  assert.equal(minutes(), 60, "a stationary held touch keeps its one-hour default");
  await pointer("pointerdown", "touch");
  await act(async () => new Promise((resolve) => setTimeout(resolve, 340)));
  await pointer("pointermove", "touch", 680);
  await pointer("pointerup", "touch", 680);
  assert.equal(minutes(), 15, "a held touch that drags can select fifteen minutes");
  await act(async () =>
    column.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientY: 675 })),
  );
  assert.equal(minutes(), 60, "double-click still creates a one-hour selection");
});
