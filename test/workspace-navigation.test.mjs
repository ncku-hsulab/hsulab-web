import assert from "node:assert/strict";
import test from "node:test";
import { workspaceLinkProps } from "../src/features/workspace/lib/nav.ts";
import { workspaceTransitionTypes } from "../src/features/workspace/lib/route-motion.ts";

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

test("route snapshots follow hierarchy and skip current-page updates and public navigation", () => {
  const previousWindow = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  const location = (href) => {
    const url = new URL(href, "http://localhost");
    return { pathname: url.pathname, searchStr: url.search };
  };
  const types = (from, to) => {
    const fromLocation = location(from);
    const toLocation = location(to);
    return workspaceTransitionTypes({
      fromLocation,
      toLocation,
      pathChanged: fromLocation.pathname !== toLocation.pathname,
    });
  };
  try {
    assert.deepEqual(types("/workspace/publish", "/workspace/content?kind=blog"), [
      "workspace",
      "forward",
    ]);
    assert.deepEqual(types("/workspace/content?kind=blog", "/workspace/publish"), [
      "workspace",
      "back",
    ]);
    assert.deepEqual(types("/workspace/content?kind=blog", "/workspace/content?kind=news"), [
      "workspace",
      "sibling",
    ]);
    assert.equal(
      types("/workspace/content?kind=blog", "/workspace/content?kind=blog&q=abc"),
      false,
    );
    assert.equal(types("/workspace/profile", "/workspace/profile#bio"), false);
    assert.equal(types("/workspace", "/zh"), false);
    assert.equal(types("/zh", "/workspace"), false);
    globalThis.window = { matchMedia: () => ({ matches: true }) };
    assert.equal(types("/workspace/publish", "/workspace/content?kind=blog"), false);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
