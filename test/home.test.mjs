import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { messages } from "../src/shared/i18n/messages.ts";

test("homepage navigation and accordion targets exist", () => {
  const html = readFileSync(new URL("../src/features/home/home.html", import.meta.url), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, "IDs must be unique");
  for (const [, target] of html.matchAll(/(?:href="#|aria-controls=")([^"]+)"/g)) {
    assert.ok(ids.includes(target), `Missing target: ${target}`);
  }
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  assert.match(html, /<canvas id="hero-canvas"/);
  assert.match(html, /<header[^>]*data-public-menu-ready="true"/);
  assert.match(html, /\{\{home\.affiliation\}\}/);
  assert.equal(messages.zh.home.affiliation, "國立成功大學");
  assert.equal(messages.zh.home.college, "敏求智慧運算學院");
  // Every interface token in the skeleton exists in both languages.
  for (const [, key] of html.matchAll(/\{\{([\w.]+)\}\}/g))
    for (const locale of ["zh", "en"]) {
      const value = key.split(".").reduce((node, part) => node?.[part], messages[locale]);
      assert.equal(typeof value, "string", `Missing ${locale} message: ${key}`);
    }
  assert.doesNotMatch(html, /id="floating-nav"/);
  assert.equal([...html.matchAll(/class="accordion__body"/g)].length, 3);
});
