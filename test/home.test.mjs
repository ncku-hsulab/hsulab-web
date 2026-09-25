import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("homepage navigation and accordion targets exist", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, "IDs must be unique");
  for (const [, target] of html.matchAll(/(?:href="#|aria-controls=")([^"]+)"/g)) {
    assert.ok(ids.includes(target), `Missing target: ${target}`);
  }
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  assert.match(html, /<canvas id="hero-canvas"/);
});
