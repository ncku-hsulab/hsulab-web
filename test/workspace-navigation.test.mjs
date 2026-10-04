import assert from "node:assert/strict";
import test from "node:test";
import { workspaceLinkProps } from "../src/features/workspace/lib/nav.ts";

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
