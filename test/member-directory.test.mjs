import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addGroup,
  BOX,
  dropWithin,
  FEATURED,
  FEATURED_LIMIT,
  layoutOf,
  moveAcross,
  moveGroup,
  removeGroup,
  UNGROUPED,
  withSavedIds,
} from "../src/features/members/lib/directory-board.ts";

const board = () => ({
  order: ["phd", "ms2"],
  boxes: { [FEATURED]: ["prof"], phd: ["a", "b"], ms2: ["c"], [UNGROUPED]: ["d"] },
  groups: {
    phd: { id: "g1", name: "博士班", nameEn: "Ph.D." },
    ms2: { id: "g2", name: "碩二", nameEn: null },
  },
});

test("a person dragged over someone in another group takes their place", () => {
  const next = moveAcross(board(), "a", "c");
  assert.deepEqual(next.boxes.phd, ["b"]);
  assert.deepEqual(next.boxes.ms2, ["a", "c"]);
});

test("a person dropped on an empty box joins it at the end", () => {
  const empty = addGroup(board(), "new-1");
  const next = moveAcross(empty, "d", `${BOX}new-1`);
  assert.deepEqual(next.boxes["new-1"], ["d"]);
  assert.deepEqual(next.boxes[UNGROUPED], []);
  assert.equal(next.groups["new-1"].id, null);
});

test("dropping within a box reorders it; hovering the same box changes nothing", () => {
  assert.deepEqual(dropWithin(board(), "a", "b").boxes.phd, ["b", "a"]);
  const same = board();
  assert.equal(moveAcross(same, "a", "b"), same);
  assert.equal(dropWithin(same, "a", null), same);
});

test("featured people can be reordered and moved like any box", () => {
  const next = moveAcross(board(), "a", "prof");
  assert.deepEqual(next.boxes[FEATURED], ["a", "prof"]);
});

test("groups reorder by dragging one onto another", () => {
  assert.deepEqual(moveGroup(board(), "ms2", "phd").order, ["ms2", "phd"]);
  assert.deepEqual(moveGroup(board(), "phd", "missing").order, ["phd", "ms2"]);
});

test("removing a group keeps its people in 未分組", () => {
  const next = removeGroup(board(), "phd");
  assert.deepEqual(next.order, ["ms2"]);
  assert.deepEqual(next.boxes[UNGROUPED], ["d", "a", "b"]);
  assert.equal(next.groups.phd, undefined);
});

test("the saved layout lists every box in order, and new groups learn their ids", () => {
  const created = addGroup(board(), "new-1", "碩一");
  const layout = layoutOf(created);
  assert.deepEqual(layout.featured, ["prof"]);
  assert.deepEqual(
    layout.groups.map((group) => [group.id, group.name, group.members]),
    [
      ["g1", "博士班", ["a", "b"]],
      ["g2", "碩二", ["c"]],
      [null, "碩一", []],
    ],
  );
  const saved = withSavedIds(created, created.order, ["g1", "g2", "g3"]);
  assert.equal(saved.groups["new-1"].id, "g3");
  assert.equal(saved.groups.phd.id, "g1");
});

test("a full featured box refuses more people instead of producing an invalid layout", () => {
  const full = Array.from({ length: FEATURED_LIMIT }, (_, index) => `f${index}`);
  const start = { ...board(), boxes: { ...board().boxes, [FEATURED]: full } };
  assert.equal(moveAcross(start, "a", `${BOX}${FEATURED}`), start);
  assert.equal(moveAcross(start, "a", "f3"), start);
  assert.equal(layoutOf(start).featured.length, FEATURED_LIMIT);
});
