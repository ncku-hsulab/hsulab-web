import assert from "node:assert/strict";
import test from "node:test";
import { slashPosition } from "../src/features/rich-text/lib/editor-viewport.ts";

const area = { left: 0, right: 375, top: 56, bottom: 452 };
test("slash menu follows a scrolling caret and fits between header and toolbar", () => {
  const caret = { top: 198, bottom: 221, left: 20 };
  const first = slashPosition(caret, area, 520);
  assert.deepEqual(first, { width: 288, left: 20, top: 229, maxHeight: 215 });
  const next = slashPosition({ ...caret, top: 113, bottom: 136 }, area, 520);
  assert.equal(first.top - next.top, 85);
  assert.equal(next.top + next.maxHeight, area.bottom - 8);
});
test("slash menu flips above keyboard, clamps horizontally and hides offscreen", () => {
  const caret = { top: 390, bottom: 413, left: 366 };
  const above = slashPosition(caret, area, 812);
  assert.equal(above.left + above.width, 367);
  assert.equal(812 - above.bottom - above.maxHeight, 64);
  assert.equal(slashPosition({ ...caret, top: 453, bottom: 476 }, area, 812), null);
  assert.equal(slashPosition({ ...caret, top: 10, bottom: 33 }, area, 812), null);
  const small = slashPosition(
    { ...caret, top: 110, bottom: 130 },
    { ...area, left: 12, right: 270 },
    812,
  );
  assert.equal(small.width, 242);
  assert.equal(small.left, 20);
});
