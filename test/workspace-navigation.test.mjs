import assert from "node:assert/strict";
import test from "node:test";
import { workspaceLinkProps } from "../src/features/workspace/lib/nav.ts";
import { phoneTabs, storedTabs, validTabChoice } from "../src/features/workspace/lib/tab-bar.ts";

test("workspace navigation keeps content filters in router search params", () => {
  assert.deepEqual(workspaceLinkProps("/workspace/calendar"), {
    to: "/workspace/calendar",
    preload: "intent",
  });
  assert.deepEqual(workspaceLinkProps("/workspace/content?kind=news"), {
    to: "/workspace/content",
    preload: "intent",
    search: { kind: "news" },
  });
});

test("the phone tab bar keeps four pages the member may open, or the default", () => {
  assert.deepEqual(
    phoneTabs([], "member").tabs.map((tab) => tab.id),
    ["home", "calendar", "settings", "profile"],
  );
  // 內容 stays a page members may choose.
  assert.deepEqual(validTabChoice(["home", "content", "calendar", "settings"], "member"), [
    "home",
    "content",
    "calendar",
    "settings",
  ]);
  assert.deepEqual(
    phoneTabs(["home", "content", "calendar", "settings"], "member").tabs.map((tab) => tab.id),
    ["home", "content", "calendar", "settings"],
  );
  assert.deepEqual(
    phoneTabs([], "editor").tabs.map((tab) => tab.id),
    ["home", "content", "calendar", "settings"],
  );
  assert.deepEqual(
    phoneTabs([], "admin").others.map((item) => item.key),
    ["profile", "analytics", "system", "cli", "docs"],
  );
  const chosen = ["settings", "home", "docs", "calendar"];
  assert.deepEqual(validTabChoice(chosen, "member"), chosen);
  assert.deepEqual(
    phoneTabs(chosen, "member").tabs.map((tab) => tab.id),
    chosen,
  );
  assert.deepEqual(validTabChoice([], "member"), []);
  // Exactly four, all different, all pages this member can open.
  assert.equal(validTabChoice(["home", "content", "calendar"], "member"), null);
  assert.equal(validTabChoice(["home", "home", "calendar", "profile"], "member"), null);
  assert.equal(validTabChoice(["home", "system", "calendar", "profile"], "member"), null);
  assert.deepEqual(validTabChoice(["home", "system", "calendar", "profile"], "admin"), [
    "home",
    "system",
    "calendar",
    "profile",
  ]);
  assert.equal(validTabChoice(["home", "blog", "calendar", "profile"], "admin"), null);
  assert.equal(validTabChoice("home", "admin"), null);
  // A stored choice that no longer fits (a lost role) falls back to the default.
  assert.deepEqual(storedTabs(["home", "system", "calendar", "profile"], "member"), []);
  // 更多 lists the rest.
  assert.ok(!phoneTabs([], "member").others.some((item) => item.key === "home"));
});
