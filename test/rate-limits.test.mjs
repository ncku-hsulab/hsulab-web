import assert from "node:assert/strict";
import { test } from "node:test";
import { FixedWindowLimiter } from "../src/server/rate-limit.server.ts";
import { performAction } from "../src/features/notifications/server/act.server.ts";
import { calendarRateLimited } from "../src/features/booking/server/member-calendar.server.ts";
import {
  crossrefPaper,
  CrossrefError,
} from "../src/features/publications/server/crossref.server.ts";

test("a window allows its limit, refuses the next use, and forgets the count when it expires", () => {
  const limiter = new FixedWindowLimiter(2, 1_000);
  assert.equal(limiter.take("a", 0), 0);
  assert.equal(limiter.take("a", 0), 0);
  assert.ok(limiter.take("a", 0) > 0, "third use in the window is refused");
  assert.equal(limiter.take("a", 1_000), 0, "a new window starts when the old one ends");
});

test("an active key keeps its count while other keys flood the table; idle keys go first", () => {
  const limiter = new FixedWindowLimiter(1, 60_000, 4);
  assert.equal(limiter.take("active", 0), 0);
  limiter.take("flood-0", 0);
  limiter.take("flood-1", 0);
  assert.ok(limiter.take("active", 0) > 0, "second use: over the limit of one");
  limiter.take("flood-2", 0);
  limiter.take("flood-3", 0); // at capacity: the least recently used key (flood-0) goes
  assert.ok(limiter.take("active", 0) > 0, "active key still remembers its count");
  assert.equal(limiter.take("flood-0", 0), 0, "the idle key was the one evicted");
});

test("expired keys are dropped before any live key", () => {
  const limiter = new FixedWindowLimiter(1, 1_000, 3);
  limiter.take("old", 0);
  limiter.take("live", 900);
  limiter.take("live", 900);
  // At capacity with "old" expired: inserting "new" removes "old" and keeps "live".
  limiter.take("new", 1_500);
  assert.ok(limiter.take("live", 1_500) > 0, "live key kept its count");
});

test("push actions are limited per client, so one client cannot block another", async () => {
  const bad = { token: "x" }; // fails validation before any database read
  for (let index = 0; index < 30; index++)
    assert.equal((await performAction(bad, "client:10.0.0.1")).error, "INVALID");
  assert.equal((await performAction(bad, "client:10.0.0.1")).error, "RATE_LIMIT");
  assert.equal((await performAction(bad, "client:10.0.0.2")).error, "INVALID");
});

test("calendar lookups are limited per viewer", () => {
  for (let index = 0; index < 240; index++) assert.equal(calendarRateLimited("viewer-a"), false);
  assert.equal(calendarRateLimited("viewer-a"), true);
  assert.equal(calendarRateLimited("viewer-b"), false);
});

test("Crossref: one lookup per member at a time; other members are not blocked", async () => {
  const realFetch = globalThis.fetch;
  const waiting = [];
  globalThis.fetch = () => new Promise((resolve) => waiting.push(resolve));
  try {
    const first = crossrefPaper("10.1000/one", "member-a");
    await assert.rejects(
      crossrefPaper("10.1000/two", "member-a"),
      (error) => error instanceof CrossrefError && error.code === "RATE_LIMIT",
    );
    const other = crossrefPaper("10.1000/three", "member-b");
    assert.equal(waiting.length, 2, "member-b's lookup reached the network");
    for (const resolve of waiting.splice(0)) resolve(new Response("", { status: 404 }));
    await assert.rejects(
      first,
      (error) => error instanceof CrossrefError && error.code === "NOT_FOUND",
    );
    await assert.rejects(
      other,
      (error) => error instanceof CrossrefError && error.code === "NOT_FOUND",
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});
