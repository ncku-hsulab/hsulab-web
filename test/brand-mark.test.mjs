import assert from "node:assert/strict";
import test from "node:test";
import {
  MARK,
  MARK_CELLS,
  MARK_VIEW,
  lockupSvg,
  markMarkup,
  markSvg,
} from "../src/features/brand/lib/mark.ts";
import { INTRO_VIEWS, columnGeometry } from "../src/features/brand/lib/mark-intro.ts";
import { sampleMarkIntro } from "../src/features/brand/lib/intro-timeline.ts";
import * as THREE from "three";

test("approved H015-01 geometry and loader finish share the aligned mark", () => {
  assert.deepEqual(MARK_CELLS, [
    [2, null, 1],
    [2, 1, 1],
    [2, null, 1],
  ]);
  const black = MARK.faces.filter((face) => face.kind === "top").flatMap((face) => face.points);
  const highest = black.reduce((a, b) => (b[1] < a[1] ? b : a));
  const lowest = black.reduce((a, b) => (b[1] > a[1] ? b : a));
  assert.ok(Math.abs(highest[0] - lowest[0]) < 1e-10);
  assert.equal(INTRO_VIEWS.logo.az, MARK_VIEW.az);
  assert.ok(MARK_VIEW.el > 0.66);
  for (const [key, value] of Object.entries(INTRO_VIEWS.logo)) {
    assert.ok(Math.abs(sampleMarkIntro(3.2).view[key] - value) < 0.000001);
  }
  const inline = markMarkup("test");
  assert.match(inline, /logo__top/);
  assert.match(inline, /logo__lit/);
  assert.doesNotMatch(inline, /logo__shade/);
  assert.match(markSvg("light"), /#171915/);
  assert.match(markSvg("light"), /#929e8d/);
  assert.match(markSvg("light"), /#d1fa55/);
  assert.doesNotMatch(markSvg("light"), /<path/);
  assert.match(lockupSvg("light"), /<path d="M[\d.]+ [\d.]+/);
  assert.match(lockupSvg("dark"), /fill="#f4f5ec"/);
});

test("joined columns have no hidden front planes", () => {
  const inside = columnGeometry(THREE, 1, false);
  const outside = columnGeometry(THREE, 1, true);
  assert.equal(inside.getAttribute("position").count, 6);
  assert.equal(outside.getAttribute("position").count, 12);
  inside.dispose();
  outside.dispose();
});
