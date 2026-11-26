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

test("a delayed interaction download keeps the loading screen and offers a reload", () => {
  const { dom, timers, classes } = loadHead();
  try {
    assert.ok(classes.contains("intro"));
    assert.ok(classes.contains("home-booting"));
    timers.get(8000)();
    timers.get(15000)();
    assert.ok(classes.contains("intro"));
    assert.ok(classes.contains("home-boot-slow"));
  } finally {
    dom.window.close();
  }
});

test("the shared deadline ends the overlay and hidden header together during a stalled animation", () => {
  const { dom, timers, classes } = loadHead("/en/");
  try {
    classes.add("loading");
    classes.remove("home-booting");
    assert.ok(classes.contains("intro"));
    let finished = false;
    dom.window.document.addEventListener(HOME_INTRO_END, () => {
      finished = true;
      assert.ok(!classes.contains("intro"));
      assert.ok(!classes.contains("loading"));
    });
    timers.get(15000)();
    assert.ok(finished);
  } finally {
    dom.window.close();
  }
});

test("reduced motion skips animation but still waits for interactions; inner pages skip both", () => {
  for (const [path, reducedMotion] of [
    ["/zh", true],
    ["/zh/research", false],
  ]) {
    const { dom, timers, classes } = loadHead(path, reducedMotion);
    try {
      assert.ok(!classes.contains("intro"));
      assert.equal(classes.contains("home-booting"), path === "/zh");
      assert.equal(timers.size, path === "/zh" ? 2 : 0);
    } finally {
      dom.window.close();
    }
  }
});

test("the intro plays once per browser; a refresh goes straight to the page", () => {
  const { dom, classes } = loadHead();
  try {
    assert.ok(classes.contains("intro"));
    classes.remove("intro", "home-booting");
    dom.window.eval(HOME_INTRO_SCRIPT);
    assert.ok(!classes.contains("intro"), "second load skips the intro");
    assert.ok(classes.contains("home-booting"), "but still waits for interactions");
  } finally {
    dom.window.close();
  }
});
