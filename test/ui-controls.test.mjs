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
    if (url.endsWith("/features/publications/server/publication-admin.functions.ts"))
      return {
        format: "module",
        shortCircuit: true,
        source: `
        export const deletionCalls = [];
        export async function getPublicationDeletion() { return { ok: true, impact: { title: "Local publication", version: 9, canDelete: true, counts: { referencingPosts: 0, authors: 2 } } }; }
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
const { DeletionWizard } = await import("../src/features/workspace/components/deletion-wizard.tsx");
const { PublicationDeletion } =
  await import("../src/features/publications/components/publication-deletion.tsx");
const { deletionCalls } =
  await import("../src/features/publications/server/publication-admin.functions.ts");
hooks.deregister();
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

test("publication deletion uses the shared impact wizard and submits the preview version only after confirmation", async (t) => {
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
  const button = (label) =>
    [...document.querySelectorAll("button")].find((entry) => entry.textContent === label);
  await click(button("刪除草稿…"));
  const dialog = document.querySelector("[role=alertdialog]");
  assert.match(dialog.textContent, /包含同筆資料的中英文欄位/);
  assert.match(dialog.textContent, /引用此成果的文章（阻擋刪除）0/);
  assert.deepEqual(deletionCalls, []);
  await click(button("永久刪除"));
  assert.equal(document.activeElement.textContent, "取消");
  assert.deepEqual(deletionCalls, []);
  await click(button("確認永久刪除"));
  assert.deepEqual(deletionCalls, [{ action: "delete", id: "local-publication-id", version: 9 }]);
  assert.equal(completed, true);
});

test("deletion wizard shows impact before choice, defaults to cancel and requires a separate final confirmation", async (t) => {
  const calls = [];
  let completed = 0;
  await mount(
    t,
    h(DeletionWizard, {
      member: true,
      load: async () => ({
        ok: true,
        impact: {
          title: "Local member",
          version: 7,
          canDelete: true,
          counts: { authorships: 0, outboxActor: 0 },
        },
      }),
      execute: async (action, version) => {
        calls.push([action, version]);
        return { ok: true };
      },
      onComplete: () => {
        completed++;
      },
    }),
  );
  const button = (label) =>
    [...document.querySelectorAll("button")].find((entry) => entry.textContent === label);
  await click(button("移除成員…"));
  assert.match(document.querySelector("[role=alertdialog]").textContent, /成果作者0通知觸發人0/);
  assert.equal(document.activeElement.textContent, "取消");
  assert.deepEqual(calls, []);
  await click(button("永久刪除"));
  assert.deepEqual(calls, [], "choosing an action does not execute it");
  await click(button("返回影響"));
  await click(button("取消"));
  assert.deepEqual(calls, []);
  await click(button("移除成員…"));
  await click(button("永久刪除"));
  await click(button("確認永久刪除"));
  assert.deepEqual(calls, [["delete", 7]]);
  assert.equal(completed, 1);
  assert.equal(document.querySelector("[role=alertdialog]"), null);
});

test("linked/referenced member offers hide only; failed deletion cannot be retried with stale impact", async (t) => {
  let calls = 0;
  await mount(
    t,
    h(DeletionWizard, {
      member: true,
      load: async () => ({
        ok: true,
        impact: {
          title: "Linked member",
          version: 2,
          canDelete: false,
          counts: { centralIdentity: 1 },
        },
      }),
      execute: async (action, version) => {
        assert.equal(action, "hide");
        assert.equal(version, 2);
        calls++;
        return { ok: false };
      },
      onComplete: () => assert.fail("failed action must not complete"),
    }),
  );
  const button = (label) =>
    [...document.querySelectorAll("button")].find((entry) => entry.textContent === label);
  await click(button("移除成員…"));
  assert.equal(button("永久刪除").disabled, true);
  await click(button("隱藏並保留歷史"));
  await click(button("確認隱藏"));
  assert.equal(calls, 1);
  assert.match(document.querySelector("[role=alert]").textContent, /重新檢查影響/);
  assert.equal(button("確認隱藏"), undefined);
  await click(button("取消"));
});

test("registered member photos block deletion with guidance to existing photo controls", async (t) => {
  await mount(
    t,
    h(DeletionWizard, {
      member: true,
      load: async () => ({
        ok: true,
        impact: {
          title: "Member with photos",
          version: 1,
          canDelete: false,
          counts: { avatar: 1, portrait: 1, group: 1, assetHistory: 2 },
        },
      }),
      execute: async () => assert.fail("photo-blocked deletion must not execute"),
      onComplete: () => assert.fail("photo-blocked deletion must not complete"),
    }),
  );
  const button = (label) =>
    [...document.querySelectorAll("button")].find((entry) => entry.textContent === label);
  await click(button("移除成員…"));
  const dialog = document.querySelector("[role=alertdialog]");
  assert.match(dialog.textContent, /取消此視窗.*「照片」.*現有照片編輯器移除目前照片/);
  assert.match(dialog.textContent, /名錄群組關聯（移除，保留群組）1/);
  assert.match(dialog.textContent, /照片操作歷史（保留，不阻擋）2/);
  assert.equal(button("永久刪除").disabled, true);
  assert.equal(button("隱藏並保留歷史").disabled, false);
  await click(button("取消"));
});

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
