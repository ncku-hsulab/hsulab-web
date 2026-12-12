import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { bindHomeSections } from "../src/features/home/lib/home-sections.ts";

test("section navigation keeps the query, respects reduced motion and avoids duplicate entries", (t) => {
  const { window } = new JSDOM(
    '<main><a href="#about">About</a><a href="#research">Research</a><section id="about" tabindex="-1"></section><section id="research" tabindex="-1"></section></main>',
    { url: "https://example.com/zh?ref=lab" },
  );
  t.after(() => window.close());
  const media = { matches: false };
  window.matchMedia = () => media;
  const root = window.document.querySelector("main");
  const navigations = [];
  const cleanup = bindHomeSections(root, (options) => {
    navigations.push(options);
    window.history.pushState({}, "", options.href);
  });
  const [about, research] = root.querySelectorAll("a");
  about.click();
  media.matches = true;
  research.click();
  const target = root.querySelector("#research");
  assert.equal(window.document.activeElement, target);
  let repeated;
  target.scrollIntoView = (options) => {
    repeated = options;
  };
  research.click();
  assert.deepEqual(repeated, { behavior: "instant" });
  assert.deepEqual(navigations, [
    { href: "/zh?ref=lab#about", hashScrollIntoView: { behavior: "smooth" } },
    { href: "/zh?ref=lab#research", hashScrollIntoView: { behavior: "instant" } },
  ]);
  assert.equal(window.history.length, 3);
  window.history.replaceState({}, "", "#about");
  window.dispatchEvent(new window.PopStateEvent("popstate"));
  assert.equal(window.document.activeElement, root.querySelector("#about"));
  cleanup();
  window.history.replaceState({}, "", "#research");
  window.dispatchEvent(new window.PopStateEvent("popstate"));
  assert.equal(window.document.activeElement, root.querySelector("#about"));
  root.addEventListener("click", (event) => event.preventDefault());
  about.click();
  assert.equal(navigations.length, 2);
});
