import assert from "node:assert/strict";
import { test } from "node:test";
import { meetingTitle, purposeFor } from "../src/features/booking/lib/booking-categories.ts";

test("choosing a category fills in its subject but never replaces typed text", () => {
  assert.equal(purposeFor("PROGRESS", ""), "進度報告");
  assert.equal(purposeFor("PAPER", "進度報告"), "論文討論");
  assert.equal(purposeFor("MEETING", "論文討論"), "");
  assert.equal(purposeFor("PAPER", "第三章初稿"), "第三章初稿");
});

test("a meeting's calendar title names its category once", () => {
  assert.equal(meetingTitle("PROGRESS", "進度報告", "A ↔ B"), "進度報告・A ↔ B");
  assert.equal(meetingTitle("PROGRESS", "第三章"), "進度報告：第三章");
  assert.equal(meetingTitle("MEETING", "第三章"), "第三章");
});
