import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { HOME_INTRO_END, HOME_INTRO_SCRIPT } from "../src/features/home/lib/intro-lifecycle.ts";

function loadHead(path = "/zh", reducedMotion = false) {
  const dom = new JSDOM("<!doctype html><html></html>", {
    url: `https://hsulab.net${path}`,
    runScripts: "outside-only",
  });
  const timers = new Map();
  dom.window.matchMedia = () => ({ matches: reducedMotion });
  dom.window.setTimeout = (callback, delay) => timers.set(delay, callback);
  dom.window.eval(HOME_INTRO_SCRIPT);
  return { dom, timers, classes: dom.window.document.documentElement.classList };
}

test("a delayed motion download reveals the homepage without replaying the intro", () => {
  const { dom, timers, classes } = loadHead();
  try {
    assert.ok(classes.contains("intro"));
    timers.get(1500)();
    assert.ok(!classes.contains("intro"));
    assert.ok(!classes.contains("loading"));
  } finally {
    dom.window.close();
  }
});

test("the shared deadline ends the overlay and hidden header together during a stalled animation", () => {
  const { dom, timers, classes } = loadHead("/en/");
  try {
    classes.add("loading");
    timers.get(1500)();
    assert.ok(classes.contains("intro"));
    let finished = false;
    dom.window.document.addEventListener(HOME_INTRO_END, () => {
      finished = true;
      assert.ok(!classes.contains("intro"));
      assert.ok(!classes.contains("loading"));
    });
    timers.get(6000)();
    assert.ok(finished);
  } finally {
    dom.window.close();
  }
});

test("reduced motion and inner pages never wait for the homepage intro", () => {
  for (const [path, reducedMotion] of [
    ["/zh", true],
    ["/zh/research", false],
  ]) {
    const { dom, timers, classes } = loadHead(path, reducedMotion);
    try {
      assert.ok(!classes.contains("intro"));
      assert.equal(timers.size, 0);
    } finally {
      dom.window.close();
    }
  }
});
