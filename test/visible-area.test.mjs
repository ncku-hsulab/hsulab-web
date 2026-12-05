import assert from "node:assert/strict";
import { test } from "node:test";
import { revealDelta, sameArea, visibleArea, withKeyboard } from "../src/lib/visible-area.ts";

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

test("a pinch zoom is not a keyboard: fixed panels keep the whole area", () => {
  assert.deepEqual(visibleArea(844, 200, 422, 2), { top: 0, height: 844, bottom: 0 });
  assert.deepEqual(visibleArea(844, 0, 464, 1.01), { top: 0, height: 464, bottom: 380 });
});

test("a predicted keyboard leaves the area above it, clamped to the screen", () => {
  assert.deepEqual(withKeyboard(844, 336), { top: 0, height: 508, bottom: 336 });
  assert.deepEqual(withKeyboard(844, 0), { top: 0, height: 844, bottom: 0 });
  assert.deepEqual(withKeyboard(300, 400.4), { top: 0, height: 0, bottom: 300 });
  assert.equal(sameArea(null, withKeyboard(844, 0)), false);
  assert.equal(sameArea(visibleArea(844, 0, 508), withKeyboard(844, 336)), true);
});

test("a field under the keyboard scrolls up into the sheet's visible part", () => {
  const view = { top: 120, bottom: 460 };
  // Already inside, with room: no scroll.
  assert.equal(revealDelta({ top: 200, bottom: 244 }, view), 0);
  // Below the visible bottom: scroll down just enough, plus the margin.
  assert.equal(revealDelta({ top: 500, bottom: 544 }, view), 100);
  // Above the top (scrolled past): scroll back up to it.
  assert.equal(revealDelta({ top: 80, bottom: 124 }, view), -56);
  // Taller than the view: its first line is enough, else bring its top in.
  assert.equal(revealDelta({ top: 200, bottom: 900 }, view), 0);
  assert.equal(revealDelta({ top: 600, bottom: 1300 }, view), 464);
});
