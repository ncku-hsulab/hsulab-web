import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

// Exercise the page's own listeners with reduced motion and no graphics context.
const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith("/home.css")) return { format: "module", source: "", shortCircuit: true };
    if (url.includes("/node_modules/gsap/")) {
      return {
        format: "module",
        shortCircuit: true,
        source: `
        export const ScrollTrigger = { refresh() {} };
        export const SplitText = {};
        export default {
          timeline: () => ({to(){return this},fromTo(){return this}}), set() {}, registerPlugin() {}, killTweensOf() {},
          context: () => ({ add: (setup) => setup(), revert() {} }),
          matchMedia: () => ({ add() {}, revert() {} }),
        };
      `,
      };
    }
    return nextLoad(url, context);
  },
});
const { mountHomeExperience } = await import("../src/features/home/lib/home-motion.ts");
hooks.deregister();

test("a cached homepage retains its controls until the document is discarded", (t) => {
  const { window } = new JSDOM(
    `
    <div id="loader"></div><header id="site-header"></header>
    <button data-shape="0" data-label="Vision"></button>
    <button data-shape="1" data-label="Language"></button>
    <span id="visual-caption-label"></span><span id="visual-caption-index"></span>
    <div class="home-about"></div><div class="home-research" id="research-accordion"></div>
    <div class="news"></div><div class="publications"></div><footer class="site-footer"></footer>
  `,
    { pretendToBeVisual: true },
  );
  t.after(() => window.close());
  window.matchMedia = () => ({ matches: true, addEventListener() {} });
  window.document.fonts = { ready: Promise.resolve() };
  for (const name of [
    "window",
    "document",
    "location",
    "AbortController",
    "requestAnimationFrame",
    "cancelAnimationFrame",
  ]) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value: window[name] });
    t.after(() =>
      previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name],
    );
  }
  const root = window.document.body;
  const dispose = mountHomeExperience(root);
  const [vision, language] = root.querySelectorAll("button");
  const caption = root.querySelector("#visual-caption-label");
  vision.click();
  assert.equal(caption.textContent, "Vision");
  window.dispatchEvent(new window.PageTransitionEvent("pagehide", { persisted: true }));
  window.dispatchEvent(new window.PageTransitionEvent("pageshow", { persisted: true }));
  language.click();
  assert.equal(caption.textContent, "Language");
  window.dispatchEvent(new window.PageTransitionEvent("pagehide", { persisted: false }));
  vision.click();
  assert.equal(caption.textContent, "Language");
  dispose();
});
