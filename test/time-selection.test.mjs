import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dragRange,
  finishDrag,
  moveDrag,
  resizeDrag,
  startDrag,
} from "../src/features/booking/lib/time-selection.ts";

const minute = 60_000;
const day = Date.UTC(2026, 10, 27);
const dayEnd = day + 24 * 60 * minute;
const at = (hours, minutes = 0) => day + (hours * 60 + minutes) * minute;

/** These cases use a 15-minute booking unit. */
const q = 15 * minute;

test("a drag covers the slots it passes, either direction, snapped to 15 minutes", () => {
  let drag = startDrag(at(9, 7), q);
  assert.equal(drag.anchor, at(9));
  drag = moveDrag(drag, at(10, 20), q);
  assert.deepEqual(dragRange(drag, dayEnd, q), { startsAt: at(9), endsAt: at(10, 30) });
  drag = moveDrag(drag, at(8, 1), q);
  assert.deepEqual(dragRange(drag, dayEnd, q), { startsAt: at(8), endsAt: at(9, 15) });
});

test("a tap selects an hour, clamped to the end of the day", () => {
  const drag = moveDrag(startDrag(at(14, 3), q), at(14, 12), q);
  assert.equal(drag.tap, true, "moving within the pressed slot is still a tap");
  assert.deepEqual(dragRange(drag, dayEnd, q), { startsAt: at(14), endsAt: at(15) });
  assert.deepEqual(dragRange(drag, dayEnd, q, 15 * minute), {
    startsAt: at(14),
    endsAt: at(14, 15),
  });
  assert.deepEqual(dragRange(startDrag(at(23, 30), q), dayEnd, q), {
    startsAt: at(23, 30),
    endsAt: dayEnd,
  });
  const nudged = moveDrag(startDrag(at(14, 3), q), at(14, 8), q, true);
  assert.equal(nudged.tap, false, "a visible drag within the slot selects just that slot");
  assert.deepEqual(dragRange(nudged, dayEnd, q), { startsAt: at(14), endsAt: at(14, 15) });
  const back = moveDrag(moveDrag(startDrag(at(14), q), at(15)), at(14), q);
  assert.equal(back.tap, false, "leaving the slot and coming back is a 15-minute drag");
  assert.deepEqual(dragRange(back, dayEnd, q), { startsAt: at(14), endsAt: at(14, 15) });
});

test("a drag started inside the kept selection redraws it", () => {
  const selected = { startsAt: at(10), endsAt: at(11) };
  // Same range again, and one hour longer, both starting inside the selection.
  const again = moveDrag(startDrag(at(10), q), at(10, 45), q);
  assert.deepEqual(finishDrag(again, { dayEnd, slot: q, selected, pressedInside: true }), {
    kind: "select",
    range: { startsAt: at(10), endsAt: at(11) },
  });
  const longer = moveDrag(startDrag(at(10, 30), q), at(11, 45), q);
  assert.deepEqual(finishDrag(longer, { dayEnd, slot: q, selected, pressedInside: true }), {
    kind: "select",
    range: { startsAt: at(10, 30), endsAt: at(12) },
  });
});

test("a tap on the kept selection opens it; a tap elsewhere selects an hour", () => {
  const selected = { startsAt: at(10), endsAt: at(11) };
  assert.deepEqual(
    finishDrag(startDrag(at(10, 20), q), { dayEnd, slot: q, selected, pressedInside: true }),
    {
      kind: "open",
    },
  );
  assert.deepEqual(
    finishDrag(startDrag(at(13), q), { dayEnd, slot: q, selected, pressedInside: false }),
    {
      kind: "select",
      range: { startsAt: at(13), endsAt: at(14) },
    },
  );
});

test("edge handles keep the other edge and may cross it", () => {
  const selected = { startsAt: at(10), endsAt: at(11) };
  const end = moveDrag(resizeDrag(selected, "end", q), at(12, 10), q);
  assert.deepEqual(dragRange(end, dayEnd, q), { startsAt: at(10), endsAt: at(12, 15) });
  const start = moveDrag(resizeDrag(selected, "start", q), at(9, 30), q);
  assert.deepEqual(dragRange(start, dayEnd, q), { startsAt: at(9, 30), endsAt: at(11) });
  const crossed = moveDrag(resizeDrag(selected, "start", q), at(11, 40), q);
  assert.deepEqual(dragRange(crossed, dayEnd, q), { startsAt: at(10, 45), endsAt: at(11, 45) });
  const untouched = resizeDrag(selected, "end", q);
  assert.deepEqual(finishDrag(untouched, { dayEnd, slot: q, selected, pressedInside: false }), {
    kind: "select",
    range: selected,
  });
});

test("the booking unit sets the grid: half-hour slots snap and size drags to 30 minutes", () => {
  const half = 30 * minute;
  const drag = moveDrag(startDrag(at(9, 20), half), at(10, 10), half);
  assert.deepEqual(dragRange(drag, dayEnd, half), { startsAt: at(9), endsAt: at(10, 30) });
  const nudged = moveDrag(startDrag(at(14, 40), half), at(14, 45), half, true);
  assert.deepEqual(dragRange(nudged, dayEnd, half), { startsAt: at(14, 30), endsAt: at(15) });
});
