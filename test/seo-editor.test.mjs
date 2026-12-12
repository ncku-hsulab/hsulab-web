import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { resolveSiteSeo } from "../src/features/site/lib/site-seo.ts";

test("saving keywords preserves title edits and a slow title save keeps later typing", async () => {
  const dom = new JSDOM("<div id='app'></div>", {
    url: "https://test.invalid/",
    pretendToBeVisual: true,
  });
  for (const name of [
    "CSS",
    "window",
    "document",
    "HTMLElement",
    "Node",
    "MutationObserver",
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "Event",
    "Element",
    "HTMLInputElement",
  ])
    globalThis[name] = dom.window[name];
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const state = {
    initial: {
      ok: true,
      version: 1,
      seo: resolveSiteSeo(null),
      overridden: {},
      imageUpload: false,
    },
    requests: [],
  };
  state.next = state.initial;
  globalThis.seoTest = state;
  const stubs = {
    "@tanstack/react-router":
      "export const getRouteApi=()=>({useLoaderData:()=>({origin:'https://test.invalid'})})",
    "@/features/workspace/lib/nav": "export const crumbsFor=()=>[]",
    "@/features/site/server/site-seo.functions": `
      export const getSiteSeoSettingsFn=async()=>globalThis.seoTest.next;
      export const saveSiteSeoFn=({data})=>new Promise(resolve=>globalThis.seoTest.requests.push({data,resolve}));
      export const resetSiteSeoFn=()=>{}, uploadShareImageFn=()=>{};
    `,
    "@ncku-hsulab/ui/info-tip": "export const InfoTip=()=>null",
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.includes("/features/site/") && specifier in stubs)
        return {
          url: "data:text/javascript," + encodeURIComponent(stubs[specifier]),
          shortCircuit: true,
        };
      return next(specifier, context);
    },
  });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { SeoSettingsPage } = await import("../src/features/site/pages/seo-settings-page.tsx");
  hooks.deregister();
  const root = createRoot(document.getElementById("app"));
  const panel = () => document.querySelector('[role="tabpanel"]:not([hidden])');
  const click = async (label, scope = document) =>
    act(async () =>
      [...scope.querySelectorAll("button")]
        .find(
          (el) =>
            el.textContent.trim() === label || el.querySelector("span")?.textContent === label,
        )
        .click(),
    );
  const type = async (value) =>
    act(async () => {
      const input = panel().querySelector("input");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  try {
    await act(async () => root.render(createElement(SeoSettingsPage, { initial: state.initial })));
    await type("標題草稿");
    await click("關鍵字");
    await act(async () => panel().querySelector("button[aria-label^='移除']").click());
    await click("儲存", panel());
    const keywordSave = state.requests.shift();
    assert.equal(keywordSave.data.group, "keywords");
    assert.equal("keywordsEn" in keywordSave.data, false);
    state.next = {
      ...state.initial,
      version: 2,
      seo: resolveSiteSeo({ keywordsZh: keywordSave.data.keywordsZh }),
    };
    await act(async () => keywordSave.resolve({ ok: true }));
    await click("標題");
    assert.equal(panel().querySelector("input").value, "標題草稿");
    await click("儲存", panel());
    const titleSave = state.requests.shift();
    await type("送出後繼續編輯");
    state.next = {
      ...state.initial,
      version: 3,
      seo: resolveSiteSeo({
        homeTitleZh: titleSave.data.titleZh,
        keywordsZh: keywordSave.data.keywordsZh,
      }),
    };
    await act(async () => titleSave.resolve({ ok: true }));
    assert.equal(panel().querySelector("input").value, "送出後繼續編輯");
    await click("取消變更", panel());
    assert.equal(panel().querySelector("input").value, "標題草稿");
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    delete globalThis.seoTest;
  }
});
