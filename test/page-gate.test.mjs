import assert from "node:assert/strict";
import { test } from "node:test";
import { createPageGate, cursorKey } from "../src/lib/page-gate.ts";

const cursor = { id: "b", updatedAt: "2026-11-27T00:00:00.000Z" };

test("one request at a time, and each cursor only once", () => {
  const gate = createPageGate();
  const ticket = gate.begin(cursor);
  assert.ok(ticket);
  assert.equal(gate.busy, true);
  assert.equal(gate.begin(cursor), null, "the same page is not asked for twice");
  assert.equal(gate.begin({ id: "c" }), null, "nothing else starts while a page loads");
  assert.equal(gate.settle(ticket, true), true);
  assert.equal(gate.busy, false);
  assert.equal(gate.begin({ ...cursor }), null, "an equal cursor is the page already loaded");
  assert.ok(gate.begin({ id: "c" }), "the following page may load");
});

test("the end of the list asks for nothing", () => {
  const gate = createPageGate();
  assert.equal(gate.begin(null), null);
  assert.equal(gate.begin(undefined), null);
  assert.equal(gate.busy, false);
});

test("a reset (new filters) makes earlier answers stale and starts over", () => {
  const gate = createPageGate();
  const old = gate.begin(cursor);
  gate.reset();
  assert.equal(gate.busy, false, "a new list is not blocked by the old request");
  assert.equal(gate.current(old), false);
  const fresh = gate.begin(cursor);
  assert.ok(fresh, "the same cursor may load again for the new list");
  assert.equal(gate.settle(old, true), false, "the late answer is ignored");
  assert.equal(gate.current(fresh), true, "and does not end the new request");
  assert.equal(gate.settle(fresh, true), true);
});

test("a failed page waits for an explicit retry", () => {
  const gate = createPageGate();
  const first = gate.begin(cursor);
  assert.equal(gate.settle(first, false), true);
  assert.equal(gate.begin(cursor), null, "scrolling near the end does not retry by itself");
  const retry = gate.begin(cursor, { retry: true });
  assert.ok(retry);
  assert.equal(gate.settle(retry, true), true);
  assert.equal(gate.begin(cursor, { retry: true }), null, "a loaded page is never fetched again");
});

test("cursor keys compare by content", () => {
  assert.equal(cursorKey({ id: "a" }), cursorKey({ id: "a" }));
  assert.notEqual(cursorKey("a"), cursorKey("b"));
});
