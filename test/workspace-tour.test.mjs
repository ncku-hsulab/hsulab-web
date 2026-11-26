import assert from "node:assert/strict";
import test from "node:test";
import { hasLevel } from "../src/features/auth/lib/website-level.ts";
import {
  atPath,
  availableTopics,
  buildPlan,
  dismissBetween,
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

test("topics follow the website level, booking first", () => {
  const member = ["booking", "calendar", "sync", "profile", "research", "blog"];
  assert.deepEqual(topicIds("member"), member);
  assert.deepEqual(topicIds("editor"), [...member, "editing"]);
  assert.deepEqual(topicIds("admin"), [...member, "editing", "admin"]);
  // Members never get steps for pages they cannot open.
  const anchors = plan("member").flatMap((step) => step.anchors);
  for (const hidden of ["drill-news", "drill-page", "drill-analytics", "drill-members"])
    assert.ok(!anchors.includes(hidden), hidden);
  assert.ok(plan("admin").some((step) => step.anchors.includes("drill-activity")));
});

test("phones get the floating add button and touch gestures", () => {
  const phone = buildPlan(tourTopics, {
    allows: allows("member"),
    viewport: "mobile",
    facts: { touch: true, editor: false },
    only: ["calendar"],
  });
  assert.deepEqual(
    phone.map((step) => step.anchors[0]),
    ["calendar-grid", "calendar-add", "calendar-views"],
  );
  assert.match(phone[0].html, /按住/);
  assert.doesNotMatch(phone[2].html, /鍵盤/);
  const desktop = plan("member", { only: ["calendar"] });
  assert.deepEqual(
    desktop.map((step) => step.anchors[0]),
    ["calendar-grid", "calendar-new-event", "calendar-views"],
  );
  assert.match(desktop[2].html, /鍵盤/);
});

test("a single topic runs alone, numbered within itself", () => {
  const sync = plan("member", { only: ["sync"] });
  assert.deepEqual(new Set(sync.map((step) => step.topic)), new Set(["sync"]));
  assert.deepEqual(
    sync.map((step) => `${step.position}/${step.count}`),
    ["1/3", "2/3", "3/3"],
  );
  // The whole tour ends by pointing at where to reopen it.
  assert.equal(plan("member").at(-1).anchors[0], "tour-entry");
});

test("the settings panel stays open between its steps and closes after", () => {
  const sync = plan("member", { only: ["sync"] });
  assert.equal(dismissBetween(sync[1], sync[2]), null);
  assert.equal(dismissBetween(sync[2], undefined), "panel-close");
  assert.equal(dismissBetween(sync[0], sync[1]), null);
  const booking = plan("member", { only: ["booking"] });
  const tabs = booking.findIndex((step) => step.anchors[0] === "booking-tabs");
  // Leaving the 預約 tab for the settings panel switches the calendar back first.
  assert.equal(dismissBetween(booking[tabs], booking[tabs + 1]), "calendar-mode-calendar");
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
  assert.equal(tourDue(null), true);
  assert.equal(tourDue(WORKSPACE_TOUR_VERSION), false);
  assert.equal(tourDue(1, 2), true);
  assert.equal(tourDue(3, 2), false);
});
