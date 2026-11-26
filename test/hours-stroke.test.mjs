import assert from "node:assert/strict";
import { test } from "node:test";
import { applyStroke, strokePaints } from "../src/features/booking/lib/hours-stroke.ts";

const empty = () => Array.from({ length: 7 }, () => Array.from({ length: 48 }, () => false));
/** Monday 09:00–12:00 painted (cells 18–23). */
const monday = () => {
  const cells = empty();
  for (let index = 18; index < 24; index++) cells[1][index] = true;
  return cells;
};
const painted = (cells, weekday) => cells[weekday].flatMap((on, index) => (on ? [index] : []));

test("a stroke paints the rectangle from where it started, Monday to Sunday", () => {
  const cells = applyStroke(empty(), { weekday: 1, index: 18 }, { weekday: 5, index: 21 });
  for (const weekday of [1, 2, 3, 4, 5])
    assert.deepEqual(painted(cells, weekday), [18, 19, 20, 21]);
  assert.deepEqual(painted(cells, 6), []);
  assert.deepEqual(painted(cells, 0), []);
  // Sunday is the last column, so a stroke from Saturday to Sunday covers just those two.
  const weekend = applyStroke(empty(), { weekday: 6, index: 0 }, { weekday: 0, index: 0 });
  assert.deepEqual(painted(weekend, 6), [0]);
  assert.deepEqual(painted(weekend, 0), [0]);
  assert.deepEqual(painted(weekend, 1), []);
});

test("starting on painted time clears while the stroke stays on painted time", () => {
  const base = monday();
  assert.equal(strokePaints(base, { weekday: 1, index: 20 }, { weekday: 1, index: 23 }), false);
  assert.deepEqual(
    painted(applyStroke(base, { weekday: 1, index: 22 }, { weekday: 1, index: 23 }), 1),
    [18, 19, 20, 21],
  );
  assert.deepEqual(
    painted(applyStroke(base, { weekday: 1, index: 20 }, { weekday: 1, index: 20 }), 1),
    [18, 19, 21, 22, 23],
    "a tap on a painted cell clears it",
  );
});

test("redrawing from inside a painted block extends it instead of erasing", () => {
  const base = monday();
  // From 10:00 (inside) down to 13:00: one hour longer than before.
  const longer = applyStroke(base, { weekday: 1, index: 20 }, { weekday: 1, index: 25 });
  assert.deepEqual(painted(longer, 1), [18, 19, 20, 21, 22, 23, 24, 25]);
  // From inside Monday across to Tuesday's empty time paints both.
  const across = applyStroke(base, { weekday: 1, index: 18 }, { weekday: 2, index: 23 });
  assert.deepEqual(painted(across, 2), [18, 19, 20, 21, 22, 23]);
  assert.deepEqual(painted(across, 1), [18, 19, 20, 21, 22, 23]);
});

test("dragging back undoes what the stroke passed", () => {
  const base = empty();
  const far = applyStroke(base, { weekday: 1, index: 18 }, { weekday: 1, index: 30 });
  assert.equal(painted(far, 1).length, 13);
  const back = applyStroke(base, { weekday: 1, index: 18 }, { weekday: 1, index: 19 });
  assert.deepEqual(painted(back, 1), [18, 19]);
  assert.deepEqual(painted(base, 1), [], "the starting cells are not changed in place");
});
