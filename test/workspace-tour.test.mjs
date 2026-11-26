import assert from "node:assert/strict";
import test from "node:test";
import { hasLevel } from "../src/features/auth/lib/website-level.ts";
import {
  afterRun,
  atPath,
  availableTopics,
  buildPlan,
  dismissBetween,
  emptyMemory,
  nextLabel,
  parseMemory,
  resumeIndex,
  seek,
} from "../src/features/tour/lib/tour-plan.ts";
import { closingTopic, tourTopics } from "../src/features/tour/lib/tour-topics.ts";
import { tourDue, WORKSPACE_TOUR_VERSION } from "../src/features/tour/lib/tour-version.ts";

const allows = (level) => (need) => hasLevel(level, need);
const topicIds = (level) => availableTopics(tourTopics, allows(level)).map((topic) => topic.id);
const plan = (level, options = {}) =>
  buildPlan([...tourTopics, closingTopic], {
    allows: allows(level),
    viewport: "desktop",
    facts: { touch: false, editor: hasLevel(level, "editor") },
    ...options,
  });
const phone = (level, only) =>
  buildPlan(tourTopics, {
    allows: allows(level),
    viewport: "mobile",
    facts: { touch: true, editor: hasLevel(level, "editor") },
    only,
  });
const anchors = (steps) => steps.map((step) => step.anchors[0]);

test("topics follow the website level, booking first", () => {
  const member = ["booking", "calendar", "sync", "profile", "research", "blog"];
  assert.deepEqual(topicIds("member"), member);
  assert.deepEqual(topicIds("editor"), [...member, "editing"]);
  assert.deepEqual(topicIds("admin"), [...member, "editing", "admin"]);
  // Members never get steps for pages they cannot open.
  const all = plan("member").flatMap((step) => step.anchors);
  for (const hidden of ["drill-news", "drill-page", "drill-analytics", "drill-members"])
    assert.ok(!all.includes(hidden), hidden);
  assert.ok(plan("admin").some((step) => step.anchors.includes("drill-activity")));
});

test("phones follow the real path: the tab, the + button, then the item in its menu", () => {
  const booking = phone("member", ["booking"]);
  assert.deepEqual(anchors(booking).slice(0, 3), [
    "nav-calendar",
    "calendar-add",
    "calendar-add-booking",
  ]);
  // The tab and the + are tapped to move on; the menu item is explained, not pressed, and
  // the menu folds again when the tour leaves it.
  assert.equal(booking[0].tap && booking[1].tap, true);
  assert.equal(booking[2].tap, false);
  assert.deepEqual(booking[2].reveal, {
    click: ["calendar-mode-calendar", "calendar-add"],
    dismiss: "calendar-add",
  });
  assert.equal(dismissBetween(booking[2], booking[3]), "calendar-add");
  assert.match(booking[2].html, /按住/);
  // Desktop has its own toolbar button instead.
  assert.deepEqual(anchors(plan("member", { only: ["booking"] })).slice(0, 2), [
    "nav-calendar",
    "calendar-find-time",
  ]);

  const calendar = phone("member", ["calendar"]);
  assert.deepEqual(anchors(calendar), [
    "calendar-grid",
    "calendar-add",
    "calendar-add-event",
    "calendar-views",
  ]);
  assert.doesNotMatch(calendar.at(-1).html, /鍵盤/);
  const desktop = plan("member", { only: ["calendar"] });
  assert.deepEqual(anchors(desktop), ["calendar-grid", "calendar-new-event", "calendar-views"]);
  assert.match(desktop[2].html, /鍵盤/);
});

test("the settings sheet opens from its button, stays open between its steps, closes after", () => {
  const sync = plan("member", { only: ["sync"] });
  assert.deepEqual(anchors(sync), [
    "calendar-sync",
    "calendar-settings-feed",
    "calendar-settings-notify",
  ]);
  assert.equal(sync[0].tap, true);
  assert.equal(dismissBetween(sync[1], sync[2]), null);
  assert.equal(dismissBetween(sync[2], undefined), "panel-close");
  const booking = plan("member", { only: ["booking"] });
  const tabs = booking.findIndex((step) => step.anchors[0] === "booking-tabs");
  // Leaving the 預約 tab for the settings switches the calendar back first.
  assert.equal(dismissBetween(booking[tabs], booking[tabs + 1]), "calendar-mode-calendar");
  // The push note is for phones, where it applies.
  assert.doesNotMatch(sync[2].html, /iPhone/);
  assert.match(phone("member", ["sync"])[2].html, /iPhone/);
});

test("a single unit runs alone, numbered within itself; the button names what follows", () => {
  const sync = plan("member", { only: ["sync"] });
  assert.deepEqual(new Set(sync.map((step) => step.topic)), new Set(["sync"]));
  assert.deepEqual(
    sync.map((step) => `${step.position}/${step.count}`),
    ["1/3", "2/3", "3/3"],
  );
  assert.equal(nextLabel(sync, 0), "下一步");
  assert.equal(nextLabel(sync, 2), "完成");
  const whole = plan("member");
  const lastBooking = whole.findLastIndex((step) => step.topic === "booking");
  assert.equal(nextLabel(whole, lastBooking), "下一單元");
  // The whole tour ends by pointing at where to reopen it.
  assert.equal(whole.at(-1).anchors[0], "tour-entry");
});

test("copy is escaped and splits what a thing is for from what to do", () => {
  const step = plan("member", { only: ["research"] }).find(
    (item) => item.anchors[0] === "list-create",
  );
  assert.match(step.html, /^<p>.+<\/p><p class="tour-action">.+<\/p>$/);
  assert.doesNotMatch(step.html, /<script|onerror/);
});

test("a stopped full tour resumes at its step, on either screen size", () => {
  const desktop = plan("member");
  const at = desktop.findIndex((step) => step.anchors[0] === "calendar-settings-feed");
  const memory = afterRun(emptyMemory(WORKSPACE_TOUR_VERSION), {
    plan: desktop,
    reached: at,
    completed: false,
    whole: true,
  });
  assert.deepEqual(memory.resume, { topic: "sync", position: 2 });
  assert.deepEqual(memory.seen, ["booking", "calendar"]);
  assert.equal(resumeIndex(desktop, memory.resume), at);
  const mobile = buildPlan([...tourTopics, closingTopic], {
    allows: allows("member"),
    viewport: "mobile",
    facts: { touch: true, editor: false },
  });
  const resumed = mobile[resumeIndex(mobile, memory.resume)];
  assert.equal(resumed.topic, "sync");
  assert.equal(resumed.position, 2);
  // Stored data from another revision or of the wrong shape starts over.
  assert.deepEqual(parseMemory({ version: 1, seen: ["sync"], resume: null }, 2), emptyMemory(2));
  assert.deepEqual(parseMemory("x", 2), emptyMemory(2));
  // Finishing clears the stop.
  assert.equal(
    afterRun(memory, { plan: desktop, reached: desktop.length - 1, completed: true, whole: true })
      .resume,
    null,
  );
});

test("missing anchors are skipped instead of ending the tour", async () => {
  const shown = new Set([2]);
  const probe = async (index) => shown.has(index);
  assert.equal(await seek(0, 1, 4, probe), 2);
  assert.equal(await seek(3, 1, 4, probe), null);
  assert.equal(await seek(1, -1, 4, probe), null);
});

test("blog steps open the list with its query", () => {
  assert.ok(
    atPath("/workspace/content?kind=blog", {
      pathname: "/workspace/content",
      search: "?kind=blog",
    }),
  );
  assert.ok(
    !atPath("/workspace/content?kind=blog", { pathname: "/workspace/content", search: "" }),
  );
});

test("the offer shows until this revision is finished or closed", () => {
  assert.equal(WORKSPACE_TOUR_VERSION, 2);
  assert.equal(tourDue(null), true);
  assert.equal(tourDue(1), true);
  assert.equal(tourDue(WORKSPACE_TOUR_VERSION), false);
  assert.equal(tourDue(3, 2), false);
});

test("a step's title never just repeats its unit's name", () => {
  for (const viewport of ["desktop", "mobile"])
    for (const step of buildPlan(tourTopics, {
      allows: () => true,
      viewport,
      facts: { touch: viewport === "mobile", editor: true },
    }))
      assert.notEqual(step.title, step.topicLabel, `${step.topic} ${step.anchors[0]}`);
});
