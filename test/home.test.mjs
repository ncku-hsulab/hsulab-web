import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("homepage navigation and accordion targets exist", () => {
  const html = readFileSync(new URL("../src/home.html", import.meta.url), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, "IDs must be unique");
  for (const [, target] of html.matchAll(/(?:href="#|aria-controls=")([^"]+)"/g)) {
    assert.ok(ids.includes(target), `Missing target: ${target}`);
  }
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  assert.match(html, /<canvas id="hero-canvas"/);
  assert.match(html, /<header[^>]*data-public-menu-ready="true"/);
  assert.match(html, /國立成功大學/);
  assert.match(html, /敏求智慧運算學院/);
  assert.doesNotMatch(html, /id="floating-nav"/);
  assert.equal([...html.matchAll(/class="accordion__body"/g)].length, 3);
});
