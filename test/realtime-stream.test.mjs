import assert from "node:assert/strict";
import { test } from "node:test";
import { EventStream } from "../src/features/realtime/lib/event-stream.ts";
import { visibleTo } from "../src/server/realtime/events.server.ts";

class FakeSource {
  readyState = 0;
  onopen = null;
  onerror = null;
  closed = false;
  listeners = new Map();
  constructor(url) {
    this.url = url;
  }
  addEventListener(type, listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.closed = true;
    this.readyState = 2;
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  fail(fatal) {
    this.readyState = fatal ? 2 : 0;
    this.onerror?.({});
  }
  emit(type, data, id = "") {
    for (const listener of this.listeners.get(type) ?? [])
      listener({ data: JSON.stringify(data), lastEventId: id });
  }
}

function harness() {
  const sources = [];
  const timers = [];
  let hidden = false;
  const visibilityListeners = new Set();
  const stream = new EventStream({
    createSource: (url) => {
      const source = new FakeSource(url);
      sources.push(source);
      return source;
    },
    visibility: {
      hidden: () => hidden,
      onChange(listener) {
        visibilityListeners.add(listener);
        return () => visibilityListeners.delete(listener);
      },
    },
    random: () => 0.5,
    setTimer: (run, ms) => {
      const timer = { run, ms, live: true };
      timers.push(timer);
      return timer;
    },
    clearTimer: (timer) => {
      timer.live = false;
    },
  });
  return {
    stream,
    sources,
    latest: () => sources.at(-1),
    pending: () => timers.filter((timer) => timer.live),
    fire(timer) {
      timer.live = false;
      timer.run();
    },
    setHidden(value) {
      hidden = value;
      for (const listener of visibilityListeners) listener();
    },
  };
}

test("one stream per tab: events reach subscribers; a refused stream backs off and resumes", () => {
  const h = harness();
  const seen = [];
  h.stream.subscribe("calendar", (data, meta) => seen.push([data, meta.id]));
  h.stream.start();
  h.stream.start();
  assert.equal(h.sources.length, 1);
  assert.equal(h.latest().url, "/api/events");
  h.latest().open();
  assert.equal(h.stream.connected, true);
  h.latest().emit("calendar", { bookingId: "b1" }, "41");
  assert.deepEqual(seen, [[{ bookingId: "b1" }, "41"]]);
  h.latest().fail(true);
  assert.equal(h.stream.connected, false);
  assert.equal(h.pending()[0].ms, 1_000);
  h.fire(h.pending()[0]);
  assert.equal(h.latest().url, "/api/events?lastEventId=41");
  h.latest().fail(true);
  assert.equal(h.pending()[0].ms, 2_000);
});

test("closed after 30 s hidden and reopened when shown", () => {
  const h = harness();
  h.stream.start();
  h.latest().open();
  h.setHidden(true);
  assert.equal(h.pending()[0].ms, 30_000);
  h.fire(h.pending()[0]);
  assert.equal(h.latest().closed, true);
  h.setHidden(false);
  assert.equal(h.sources.length, 2);
  h.stream.stop();
  assert.equal(h.latest().closed, true);
});

test("a reconnect after a gap asks pages to refetch; the server's planned one does not", () => {
  const h = harness();
  const reconnects = [];
  h.stream.onStatus((connected, reconnected) => connected && reconnects.push(reconnected));
  h.stream.start();
  h.latest().open();
  h.latest().emit("reconnect", {});
  assert.equal(h.sources.length, 2, "reopened at once");
  h.latest().open();
  h.latest().fail(true);
  h.fire(h.pending()[0]);
  h.latest().open();
  assert.deepEqual(reconnects, [false, false, true]);
});

test("replaced by another tab: waits the longest backoff", () => {
  const h = harness();
  h.stream.start();
  h.latest().open();
  h.latest().emit("replaced", {});
  assert.equal(h.latest().closed, true);
  assert.equal(h.pending()[0].ms, 30_000);
});

test("events reach only their members", () => {
  assert.equal(visibleTo({ memberIds: ["a"], everyone: false }, { memberId: "a" }), true);
  assert.equal(visibleTo({ memberIds: ["a"], everyone: false }, { memberId: "b" }), false);
  assert.equal(visibleTo({ memberIds: [], everyone: true }, { memberId: "b" }), true);
});
