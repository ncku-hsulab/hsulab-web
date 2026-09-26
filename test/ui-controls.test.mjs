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
const { UiSelect } = await import("../src/ui-select.tsx");
const { ConfirmationProvider, useConfirm } = await import("../src/workspace/confirm.tsx");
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

test("select reports enabled changes and submits the controlled hidden value, not disabled choices", async (t) => {
  const changes = [];
  function Form() {
    const [value, setValue] = useState("draft");
    return h(
      "form",
      null,
      h(UiSelect, {
        name: "visibility",
        "aria-label": "Visibility",
        value,
        onValueChange(next) {
          changes.push(next);
          setValue(next);
        },
        options: [
          { value: "draft", label: "Draft" },
          { value: "public", label: "Public" },
          { value: "locked", label: "Locked", disabled: true },
        ],
      }),
    );
  }
  const host = await mount(t, h(Form));
  const submitted = () => new dom.window.FormData(host.querySelector("form")).get("visibility");
  assert.equal(host.querySelector('input[name="visibility"]').type, "hidden");
  assert.equal(submitted(), "draft");
  assert.deepEqual(changes, []);
  // Radix opens from keyboard in jsdom (no pointer events).
  await act(async () =>
    host
      .querySelector('[role="combobox"]')
      .dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  const option = (label) =>
    [...document.querySelectorAll('[role="option"]')].find((node) => node.textContent === label);
  const locked = option("Locked");
  assert.equal(locked?.getAttribute("aria-disabled"), "true");
  await click(locked);
  assert.deepEqual(changes, []);
  assert.equal(submitted(), "draft");
  await click(option("Public"));
  assert.deepEqual(changes, ["public"]);
  assert.equal(submitted(), "public");
  assert.match(host.querySelector('[role="combobox"]').textContent, /Public/);
});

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
