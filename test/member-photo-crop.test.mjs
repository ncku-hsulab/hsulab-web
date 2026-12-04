import assert from "node:assert/strict";
import { test } from "node:test";
import { centredCrop } from "../src/features/members/server/media.server.ts";

test("without a chosen crop, photos keep the largest centred area at their aspect ratio", () => {
  assert.deepEqual(centredCrop(1600, 800, "avatar"), { x: 0.25, y: 0, width: 0.5, height: 1 });
  assert.deepEqual(centredCrop(800, 1600, "avatar"), { x: 0, y: 0.25, width: 1, height: 0.5 });
  // Portrait is 3:4: a square image loses a quarter of its width.
  assert.deepEqual(centredCrop(1200, 1200, "portrait"), {
    x: 0.125,
    y: 0,
    width: 0.75,
    height: 1,
  });
  assert.deepEqual(centredCrop(900, 1200, "portrait"), { x: 0, y: 0, width: 1, height: 1 });
});
