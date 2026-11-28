import assert from "node:assert/strict";
import { test } from "node:test";
import { sharedBlocks } from "../src/features/booking/lib/member-calendar.ts";

const time = (hour) => new Date(Date.UTC(2026, 11, 1, hour));
const base = { allDay: false, isBooking: false, detail: null, meeting: null };

test("private time becomes an anonymous busy block with nothing but its time", () => {
  // Extra fields a careless caller might pass along never come out.
  const [busy] = sharedBlocks([
    { ...base, startsAt: time(3), endsAt: time(4), id: "evt_1", title: "x", notes: "y" },
  ]);
  assert.deepEqual(busy, {
    key: "0",
    kind: "busy",
    startsAt: time(3).toISOString(),
    endsAt: time(4).toISOString(),
    allDay: false,
  });
});

test("public events keep title and place; untitled ones get a neutral name", () => {
  const blocks = sharedBlocks([
    { ...base, startsAt: time(5), endsAt: time(6), detail: { title: "", location: "" } },
    {
      ...base,
      startsAt: time(1),
      endsAt: time(2),
      detail: { title: "Seminar", location: "R301" },
    },
    {
      ...base,
      isBooking: true,
      startsAt: time(7),
      endsAt: time(8),
      detail: { title: null, location: null },
    },
  ]);
  assert.deepEqual(
    blocks.map((block) => [block.key, block.kind, block.title, block.location]),
    [
      ["0", "event", "Seminar", "R301"],
      ["1", "event", "行程", null],
      ["2", "event", "會議", null],
    ],
  );
});

test("a progress report shows its public view, even on a private calendar entry", () => {
  const meeting = {
    category: "PROGRESS",
    purpose: "進度報告",
    location: "Lab",
    organizer: "A",
    people: ["B"],
  };
  const [block] = sharedBlocks([
    { ...base, isBooking: true, startsAt: time(9), endsAt: time(10), meeting },
  ]);
  assert.deepEqual(block, {
    key: "0",
    kind: "meeting",
    startsAt: time(9).toISOString(),
    endsAt: time(10).toISOString(),
    allDay: false,
    ...meeting,
  });
});
