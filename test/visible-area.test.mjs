import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleArea } from "../src/lib/visible-area.ts";

test("with no keyboard the whole fixed area is visible", () => {
  assert.deepEqual(visibleArea(844, 0, 844), { top: 0, height: 844, bottom: 0 });
});

test("a keyboard leaves the visible area above it, measured against the fixed area", () => {
  // iPhone: 844pt layout, keyboard plus accessory bar 380pt.
  assert.deepEqual(visibleArea(844, 0, 464), { top: 0, height: 464, bottom: 380 });
  // Safari panned the visual viewport down to reveal a field.
  assert.deepEqual(visibleArea(844, 120, 464), { top: 120, height: 464, bottom: 260 });
});

test("a stale offset after the keyboard closes does not lift a full-height viewport", () => {
  assert.deepEqual(visibleArea(844, 380, 844), { top: 0, height: 844, bottom: 0 });
  assert.deepEqual(visibleArea(844, 12, 843.6), { top: 0, height: 844, bottom: 0 });
});

test("offsets past the fixed area are clamped and values are whole pixels", () => {
  assert.deepEqual(visibleArea(844, 600, 464), { top: 600, height: 244, bottom: 0 });
  assert.deepEqual(visibleArea(844, -8, 463.7), { top: 0, height: 464, bottom: 380 });
  assert.deepEqual(visibleArea(0, 10, 10), { top: 0, height: 0, bottom: 0 });
});
