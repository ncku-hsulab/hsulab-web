import assert from "node:assert/strict";
import { test } from "node:test";
import {
  backoffMinutes,
  giveUpAfterMs,
  isStale,
  nextAttempt,
  quietUntil,
} from "../src/features/notifications/lib/schedule.ts";
import {
  categories,
  channelEnabled,
  defineTopic,
} from "../src/features/notifications/lib/topic.ts";
import { FixedWindowLimiter } from "../src/server/rate-limit.server.ts";
import { renderStored, topicKeys } from "../src/features/notifications/server/catalog.server.ts";

const minute = 60_000;

test("retries back off 1, 5, 30, then every 120 minutes, and give up a day after creation", () => {
  assert.deepEqual(backoffMinutes, [1, 5, 30, 120]);
  const created = new Date("2026-11-27T00:00:00.000Z");
  const at = (failures, now = created) =>
    (nextAttempt(failures, created, now).getTime() - now.getTime()) / minute;
  assert.deepEqual(
    [1, 2, 3, 4, 7].map((failures) => at(failures)),
    [1, 5, 30, 120, 120],
  );
  // 22 hours in, another 120 minutes would pass the day: given up.
  assert.equal(nextAttempt(5, created, new Date(created.getTime() + 22.5 * 3_600_000)), null);
  assert.ok(nextAttempt(5, created, new Date(created.getTime() + 21 * 3_600_000)));
  assert.equal(isStale(created, new Date(created.getTime() + giveUpAfterMs)), false);
  assert.equal(isStale(created, new Date(created.getTime() + giveUpAfterMs + 1)), true);
});

test("quiet hours hold deliveries until they end, across midnight and in the member's zone", () => {
  const quiet = { start: 22 * 60, end: 7 * 60, timeZone: "Asia/Taipei" };
  // 23:30 Taipei (15:30 UTC): wait until 07:00 Taipei (23:00 UTC).
  assert.equal(
    quietUntil(new Date("2026-11-27T15:30:20.500Z"), quiet).toISOString(),
    "2026-11-27T23:00:00.000Z",
  );
  // 06:59 Taipei: one minute left.
  assert.equal(
    quietUntil(new Date("2026-11-27T22:59:00.000Z"), quiet).toISOString(),
    "2026-11-27T23:00:00.000Z",
  );
  // 07:00 and 21:59 Taipei are outside.
  assert.equal(quietUntil(new Date("2026-11-27T23:00:00.000Z"), quiet), null);
  assert.equal(quietUntil(new Date("2026-11-27T13:59:00.000Z"), quiet), null);
  // A daytime window (13:00–14:00) does not span midnight.
  const lunch = { start: 13 * 60, end: 14 * 60, timeZone: "UTC" };
  assert.equal(
    quietUntil(new Date("2026-11-27T13:15:00.000Z"), lunch).toISOString(),
    "2026-11-27T14:00:00.000Z",
  );
  assert.equal(quietUntil(new Date("2026-11-27T12:59:00.000Z"), lunch), null);
  assert.equal(quietUntil(new Date(), null), null);
  assert.equal(quietUntil(new Date(), { ...quiet, timeZone: "Not/AZone" }), null);
});

test("a channel is on when required, else as saved, else the topic's and category's default", () => {
  const topic = { category: "reminder", defaults: undefined, required: undefined };
  assert.equal(channelEnabled(topic, "email", undefined), categories.reminder.defaults.email);
  assert.equal(channelEnabled(topic, "push", undefined), true);
  assert.equal(channelEnabled(topic, "push", { push: false }), false);
  assert.equal(channelEnabled({ ...topic, defaults: { email: true } }, "email", {}), true);
  assert.equal(
    channelEnabled({ ...topic, required: ["email"] }, "email", { email: false }),
    true,
    "security topics cannot be switched off",
  );
  assert.throws(() => defineTopic({ key: "Not a key" }));
});

test("every registered topic renders its stored facts and refuses rows that do not fit", () => {
  assert.ok(topicKeys().includes("booking.requested"));
  assert.ok(topicKeys().includes("collaboration.coauthor_added"));
  const row = {
    id: "n1",
    topic: "booking.requested",
    subjectType: "booking",
    subjectId: "b1",
    url: "/workspace/calendar?booking=b1",
    data: {
      title: "Lab\nmeeting",
      startsAt: "2026-12-01T02:00:00.000Z",
      endsAt: "2026-12-01T03:00:00.000Z",
      location: "Room 1",
      organizerId: "o1",
    },
  };
  const context = { recipientId: "r1", timeZone: "Asia/Taipei", actorName: "Alice" };
  const rendered = renderStored(row, context);
  assert.equal(rendered.title, "Alice邀請你參加「Lab meeting」");
  assert.equal(rendered.tag, "b1");
  assert.deepEqual(Object.keys(rendered.topic.actions), ["accept", "decline"]);
  assert.match(rendered.text, /^Alice邀請你參加「Lab meeting」\n/);
  assert.match(rendered.text, /\/workspace\/calendar\?booking=b1/);
  assert.equal(renderStored({ ...row, data: { title: 1 } }, context), null);
  assert.equal(renderStored({ ...row, topic: "unknown.topic" }, context), null);
  const collab = renderStored(
    {
      ...row,
      topic: "collaboration.edited",
      subjectType: "post",
      data: { title: "Notes", kind: "blog" },
    },
    { ...context, actorName: null },
  );
  assert.equal(collab.title, "有人修改了你共同署名的文章「Notes」");
});

test("the action endpoint's limiter bounds each client per window", () => {
  const key = `test:${Math.random()}`;
  const now = 1_000_000;
  const limiter = new FixedWindowLimiter(30, 10 * minute);
  for (let i = 0; i < 30; i++) assert.equal(limiter.take(key, now), 0);
  assert.ok(limiter.take(key, now) > 0);
  assert.equal(limiter.take(key, now + 10 * minute), 0, "a new window starts over");
});
