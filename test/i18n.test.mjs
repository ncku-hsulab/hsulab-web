import assert from "node:assert/strict";
import test from "node:test";
import { localePath, negotiateLocale, switchLocalePath } from "../src/shared/i18n/locales.ts";

test("language prefixes are added and swapped without touching the rest of the path", () => {
  assert.equal(localePath("en", "/"), "/en");
  assert.equal(localePath("zh", "/blogs/a-post"), "/zh/blogs/a-post");
  assert.equal(switchLocalePath("/zh/blogs/a-post", "en"), "/en/blogs/a-post");
  assert.equal(switchLocalePath("/en", "zh"), "/zh");
  // Only a whole leading segment counts as a language.
  assert.equal(switchLocalePath("/english/x", "zh"), "/zh/english/x");
});

test("the saved choice wins, then Accept-Language by weight, then Chinese", () => {
  assert.equal(negotiateLocale("en", "zh-TW"), "en");
  assert.equal(negotiateLocale(undefined, "en-US,en;q=0.9,zh-TW;q=0.8"), "en");
  assert.equal(negotiateLocale(undefined, "fr;q=1,zh-Hant;q=0.7,en;q=0.5"), "zh");
  assert.equal(negotiateLocale("fr", "de"), "zh");
  assert.equal(negotiateLocale(undefined, null), "zh");
});
