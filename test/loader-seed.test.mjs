import assert from "node:assert/strict";
import test from "node:test";
import { extendedBeyond, shouldReseed } from "../src/hooks/use-loader-seed.ts";

test("a page takes newer loader data only while nothing is being edited", () => {
  const taken = { items: [] };
  const newer = { items: [] };
  assert.equal(shouldReseed(taken, newer, true), true);
  assert.equal(shouldReseed(taken, newer, false), false, "an unsaved edit is never replaced");
  assert.equal(shouldReseed(taken, taken, true), false, "the same read is not applied twice");
});

test("a list extended by more pages keeps them until it is back to one page", () => {
  const first = { state: "ready", items: [1, 2], nextCursor: "c" };
  assert.equal(
    extendedBeyond({ state: "ready", items: [1, 2, 3, 4], nextCursor: null }, first),
    true,
  );
  assert.equal(extendedBeyond({ state: "ready", items: [1, 2], nextCursor: "c" }, first), false);
  assert.equal(
    extendedBeyond(
      { state: "ready", items: [1, 2, 3], nextCursor: null },
      { state: "ready", items: [1], nextCursor: null },
    ),
    false,
    "a one-page read covers the whole list",
  );
  assert.equal(extendedBeyond({ state: "FORBIDDEN", items: [] }, first), false);
});
