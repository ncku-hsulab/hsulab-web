import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  pretendToBeVisual: true,
});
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
  "HTMLElement",
  "Element",
  "SVGElement",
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
const { act, createElement: h, useEffect } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ViewTransition } = await import("../src/features/workspace/components/view-transition.tsx");
const { RouteView } = await import("../src/features/workspace/components/route-view.tsx");

async function mount(t) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  t.after(async () => {
    await act(async () => root.unmount());
    host.remove();
  });
  return { host, render: async (element) => act(async () => root.render(element)) };
}

test("live router views mount once per committed key and data updates do not remount them", async (t) => {
  const { host, render } = await mount(t);
  let reads = 0;
  function LiveView({ value }) {
    useEffect(() => {
      reads += 1;
    }, []);
    return h("output", null, value);
  }
  const view = (key, depth, value) => h(RouteView, { viewKey: key, depth }, h(LiveView, { value }));
  await render(view("overview", 0, "Overview"));
  await render(view("calendar", 0, "Loading"));
  await render(view("calendar", 0, "Calendar data"));
  assert.equal(reads, 2);
  assert.equal(host.querySelectorAll("output").length, 1, "never retain a second live Outlet");
  assert.equal(host.textContent, "Calendar data");
  await render(view("editor", 1, "Editor"));
  await render(view("overview", 0, "Overview"));
  assert.equal(reads, 4);
  assert.equal(host.querySelectorAll("output").length, 1);
});

test("hierarchical replacement enters immediately and makes the outgoing view inert", async (t) => {
  const { host, render } = await mount(t);
  const view = (key, depth) => h(ViewTransition, { viewKey: key, depth }, h("button", null, key));
  await render(view("system", 0));
  await render(view("audit", 1));
  assert.equal(host.querySelector('[data-view-key="system"]').hasAttribute("inert"), true);
  const active = host.querySelectorAll("[data-view-key]:not([inert])");
  assert.equal(active.length, 1);
  assert.equal(active[0].textContent, "audit", "new view does not wait for the old exit");
  await render(view("system", 0));
  assert.equal(host.querySelectorAll("[data-view-key]:not([inert])").length, 1);
  assert.equal(host.querySelector("[data-view-key]:not([inert])").textContent, "system");
});
