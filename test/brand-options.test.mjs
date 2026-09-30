import assert from "node:assert/strict";
import test from "node:test";
import {
  BRAND_OPTIONS,
  optionFrame,
  randomBrandOption,
} from "../src/features/brand/lib/brand-options.ts";
import { INTRO_VIEWS } from "../src/features/brand/lib/mark-intro.ts";
import { sampleMarkIntro } from "../src/features/brand/lib/intro-timeline.ts";

test("H015 proposals keep each face one colour and sample the homepage loader motion", () => {
  assert.equal(BRAND_OPTIONS.length, 2);
  assert.equal(new Set(BRAND_OPTIONS.map(({ id }) => id)).size, 2);
  const first = BRAND_OPTIONS[0];
  assert.deepEqual(first.cells, [
    [2, null, 1],
    [2, 1, 1],
    [2, null, 1],
  ]);
  const final = optionFrame(first, 1);
  const masks = new Set();
  for (const option of BRAND_OPTIONS) {
    assert.ok(option.score >= 85);
    assert.equal(option.cells, first.cells);
    assert.equal(option.palette, first.palette);
    assert.equal(option.faces.top, "dark");
    assert.equal(option.faces.accent, "highlight");
    const projection = optionFrame(option, 1);
    assert.deepEqual(projection, final);
    const black = projection.faces
      .filter((face) => option.faces[face.kind] === "dark")
      .flatMap((face) => face.points);
    const highest = black.reduce((a, b) => (b[1] < a[1] ? b : a));
    const lowest = black.reduce((a, b) => (b[1] > a[1] ? b : a));
    assert.ok(Math.abs(highest[0] - lowest[0]) < 0.00001);
    const mask = projection.faces
      .map((face) => Number(option.faces[face.kind] === "transparent"))
      .join("");
    assert.match(mask, /1/);
    assert.match(mask, /0/);
    masks.add(mask);
  }
  assert.equal(masks.size, 2);
  assert.deepEqual(sampleMarkIntro(0).view, INTRO_VIEWS.start);
  for (const [key, value] of Object.entries(INTRO_VIEWS.logo)) {
    assert.ok(Math.abs(sampleMarkIntro(3.2).view[key] - value) < 0.000001);
  }
  assert.equal(sampleMarkIntro(3.2).rise(0, 0), 1);
});

test("random studies keep both complete face palettes and two coherent column levels", () => {
  const lenses = new Set();
  for (let seed = 0; seed < 20; seed++) {
    const base = BRAND_OPTIONS[seed % 2];
    const option = randomBrandOption(base.id, seed);
    assert.deepEqual(option, randomBrandOption(base.id, seed));
    assert.equal(option.faces, base.faces);
    assert.equal(option.palette, base.palette);
    assert.equal(option.score, undefined);
    const left = option.cells[0][0];
    const right = option.cells[0][2];
    assert.deepEqual([left, right].sort(), [1, 2]);
    assert.ok(option.cells.every((row) => row[0] === left && row[2] === right));
    assert.ok(optionFrame(option, 1).faces.length > 0);
    lenses.add(option.camera.projection);
  }
  assert.deepEqual([...lenses].sort(), ["orthographic", "perspective"]);
});
