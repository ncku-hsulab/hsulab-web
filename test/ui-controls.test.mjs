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
    if (url.endsWith(".module.css"))
      return { format: "module", source: "export default {}", shortCircuit: true };
    return nextLoad(url, context);
  },
});
const { ConfirmationProvider, useConfirm } =
  await import("../src/features/workspace/components/confirm.tsx");
hooks.deregister();
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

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
