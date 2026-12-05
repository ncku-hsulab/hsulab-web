import assert from "node:assert/strict";
import test from "node:test";
import {
  advance,
  atStart,
  isRunning,
  located,
  pathMatches,
  startState,
  tourAllowed,
  validateTours,
} from "../src/features/tour/lib/model.ts";
import { tourById, tours } from "../src/features/tour/lib/tours.ts";

const def = {
  id: "post.write",
  title: "發一篇文章",
  start: "/workspace/content?kind=blog",
  steps: [
    { anchor: "list-create", title: "寫新文章", until: { kind: "click" } },
    { anchor: "editor", title: "到編輯頁", until: { kind: "path", match: "/workspace/content" } },
    { anchor: "maybe", title: "選用", until: { kind: "next" }, optional: true },
    { anchor: "save", title: "儲存", until: { kind: "visible", anchor: "saved-row" } },
    { anchor: "dialog", title: "關閉", until: { kind: "gone" } },
  ],
};

test("the website's tours are valid: 2–6 steps, unique ids, one-word anchors", () => {
  assert.deepEqual(validateTours(tours), []);
  assert.deepEqual(
    tours.map((tour) => tour.id),
    ["booking.create", "profile.update", "post.write", "publication.add"],
  );
  for (const tour of tours) assert.ok(tour.start.startsWith("/workspace/"), tour.id);
});

test("validateTours names each problem", () => {
  const short = { id: "a", title: "A", start: "/x", steps: [def.steps[0]] };
  const long = { ...def, id: "b", steps: [...def.steps, ...def.steps] };
  const blank = {
    id: "c",
    title: "C",
    start: "x",
    steps: [
      { anchor: " ", title: "空", until: { kind: "click" } },
      { anchor: "two names", title: "", until: { kind: "visible", anchor: "" } },
    ],
  };
  const problems = validateTours([short, long, blank, { ...short, steps: def.steps.slice(0, 2) }]);
  assert.ok(problems.some((line) => line.startsWith("a: 1 steps")));
  assert.ok(problems.some((line) => line.startsWith("b: 10 steps")));
  assert.ok(problems.includes("a: duplicate id"));
  assert.ok(problems.includes("c: start must be a path"));
  assert.ok(problems.includes("c step 1: anchor must be one name"));
  assert.ok(problems.includes("c step 2: anchor must be one name"));
  assert.ok(problems.includes("c step 2: empty title"));
  assert.ok(problems.includes("c step 2: visible needs an anchor"));
});

test("a step moves on only when its own until happens", () => {
  let state = startState("post.write");
  assert.deepEqual(state, { id: "post.write", index: 0, status: "waiting-anchor" });
  // Another control's click, a path or a next do not count for a click step.
  assert.equal(advance(def, state, { type: "click", anchor: "save" }), state);
  assert.equal(advance(def, state, { type: "next" }), state);
  assert.equal(advance(def, state, { type: "path", pathname: "/workspace/content" }), state);
  state = advance(def, state, { type: "click", anchor: "list-create" });
  assert.deepEqual(state, { id: "post.write", index: 1, status: "waiting-anchor" });

  // path: a string is a prefix of pathname + search.
  assert.equal(advance(def, state, { type: "path", pathname: "/workspace/cal" }), state);
  state = advance(def, state, { type: "path", pathname: "/workspace/content?kind=blog" });
  assert.equal(state.index, 2);

  state = advance(def, state, { type: "next" });
  assert.equal(state.index, 3);
  // visible: the named other anchor appeared.
  assert.equal(advance(def, state, { type: "visible", anchor: "save" }), state);
  state = advance(def, state, { type: "visible", anchor: "saved-row" });
  assert.equal(state.index, 4);
  // gone: this step's anchor left; the last step finishes the tour.
  assert.equal(advance(def, state, { type: "gone", anchor: "save" }), state);
  state = advance(def, state, { type: "gone", anchor: "dialog" });
  assert.deepEqual(state, { id: "post.write", index: 4, status: "done" });
  assert.equal(isRunning(state), false);
  // A finished tour ignores everything.
  assert.equal(advance(def, state, { type: "end" }), state);
});

test("timeouts skip optional steps and end the tour on required ones; end always ends", () => {
  const optional = { id: "post.write", index: 2, status: "waiting-anchor" };
  assert.deepEqual(advance(def, optional, { type: "timeout" }), {
    id: "post.write",
    index: 3,
    status: "waiting-anchor",
  });
  const required = { id: "post.write", index: 3, status: "active" };
  assert.deepEqual(advance(def, required, { type: "timeout" }), { ...required, status: "ended" });
  assert.deepEqual(advance(def, required, { type: "end" }), { ...required, status: "ended" });
  // An optional last step that never appears finishes the tour.
  const lastOptional = { ...def, steps: [def.steps[0], def.steps[2]] };
  assert.equal(
    advance(lastOptional, { id: "post.write", index: 1, status: "active" }, { type: "timeout" })
      .status,
    "done",
  );
  // Another tour's state is never changed.
  const other = { id: "booking.create", index: 0, status: "active" };
  assert.equal(advance(def, other, { type: "click", anchor: "list-create" }), other);
});

test("finding the anchor switches between waiting and active", () => {
  const waiting = startState("post.write");
  const active = located(waiting, true);
  assert.equal(active.status, "active");
  assert.equal(located(active, true), active);
  assert.equal(located(active, false).status, "waiting-anchor");
  const done = { ...active, status: "done" };
  assert.equal(located(done, false), done);
});

test("paths, start pages and who may take a tour", () => {
  assert.equal(pathMatches("/workspace/profile", "/workspace/profile?section=bio"), true);
  assert.equal(pathMatches(/section=bio$/, "/workspace/profile?section=bio"), true);
  assert.equal(pathMatches("/workspace/profile", "/workspace/calendar"), false);

  const start = "/workspace/content?kind=blog";
  assert.equal(atStart(start, { pathname: "/workspace/content", search: "?kind=blog" }), true);
  assert.equal(
    atStart(start, { pathname: "/workspace/content", search: "?kind=blog&create=true" }),
    true,
  );
  assert.equal(atStart(start, { pathname: "/workspace/content", search: "?kind=news" }), false);
  assert.equal(atStart("/workspace/calendar", { pathname: "/workspace", search: "" }), false);

  const booking = tourById("booking.create");
  assert.equal(tourAllowed(booking, { level: "member" }), true);
  assert.equal(tourAllowed(booking, { level: null }), false);
  assert.equal(tourById("nope"), undefined);
});

test("each website tour walks its real controls in order", () => {
  const anchors = (id) => tourById(id).steps.map((step) => step.anchor);
  assert.deepEqual(anchors("booking.create"), [
    "booking-start",
    "calendar-add-booking",
    "booking-people",
    "booking-arrange",
    "booking-next",
    "booking-send",
  ]);
  // Phones open the + menu first; wide screens skip that step.
  assert.equal(tourById("booking.create").steps[1].optional, true);
  assert.deepEqual(anchors("profile.update").slice(0, 3), [
    "profile-section-photos",
    "profile-avatar-upload",
    "profile-photo-apply",
  ]);
  assert.deepEqual(anchors("post.write"), ["list-create", "post-title", "post-publish"]);
  assert.deepEqual(anchors("publication.add"), [
    "list-create",
    "publication-source",
    "publication-create",
    "publication-publish",
  ]);
  // No step is only an explanation: every tour advances on the person's actions.
  for (const tour of tours)
    for (const step of tour.steps) assert.notEqual(step.until.kind, "next", tour.id);
});
