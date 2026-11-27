import assert from "node:assert/strict";
import { test } from "node:test";
import {
  deletionFriction,
  holdDuration,
  holdProgress,
  holdStep,
  initialHold,
} from "../src/features/workspace/lib/deletion-friction.ts";

test("a record alone gets one confirmation; a cascade or stated level asks to hold", () => {
  assert.equal(deletionFriction({ removed: ["這篇文章"], changed: [] }), "confirm");
  assert.equal(deletionFriction({ removed: [], changed: [] }), "confirm");
  assert.equal(deletionFriction({ removed: ["成員檔案", "3 則通知"], changed: [] }), "hold");
  assert.equal(deletionFriction({ removed: ["這篇文章"], changed: ["導覽連結移除"] }), "hold");
  assert.equal(
    deletionFriction({ removed: ["這一次", "提醒"], changed: ["訂閱更新"], level: "confirm" }),
    "confirm",
  );
  assert.equal(deletionFriction({ removed: ["行程"], changed: [], level: "hold" }), "hold");
});

test("holding confirms only after the full duration; an early release cancels", () => {
  let state = holdStep(initialHold, { type: "press", at: 1000 });
  assert.equal(state.phase, "holding");
  assert.equal(holdProgress(state, 1500), 0.5);
  state = holdStep(state, { type: "release", at: 1400 });
  assert.deepEqual(state, { phase: "idle", startedAt: null, releasedEarly: true });
  assert.equal(holdProgress(state, 1600), 0);

  state = holdStep(state, { type: "press", at: 2000 });
  assert.equal(state.releasedEarly, false, "pressing again clears the hint");
  assert.equal(holdStep(state, { type: "press", at: 2100 }), state, "a repeat press is ignored");
  assert.equal(holdStep(state, { type: "elapse", at: 2999 }).phase, "holding", "early timer");
  state = holdStep(state, { type: "elapse", at: 2000 + holdDuration });
  assert.equal(state.phase, "confirmed");
  assert.equal(holdProgress(state, 0), 1);
  assert.equal(holdStep(state, { type: "release", at: 9999 }), state, "confirmed stays put");
  assert.deepEqual(holdStep(state, { type: "reset" }), initialHold);
});

test("a release after the duration still confirms when the timer was late", () => {
  const holding = holdStep(initialHold, { type: "press", at: 0 });
  assert.equal(holdStep(holding, { type: "release", at: holdDuration + 5 }).phase, "confirmed");
  assert.equal(holdStep(initialHold, { type: "release", at: 10 }), initialHold);
});
