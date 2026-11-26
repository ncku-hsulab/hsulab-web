import assert from "node:assert/strict";
import { test } from "node:test";
import { findSubject, subjectWindow } from "../src/features/booking/lib/calendar-subject.ts";

const at = "2026-11-30T01:00:00.000Z";
const calendar = {
  invitations: [{ bookingId: "invited" }],
  organizing: [{ bookingId: "mine" }],
  events: [
    { id: "weekly", startsAt: "2026-11-23T01:00:00.000Z", booking: null },
    { id: "weekly", startsAt: at, booking: null },
    { id: "meeting-event", startsAt: at, booking: { id: "mine" } },
    { id: "joined-event", startsAt: at, booking: { id: "joined" } },
  ],
};

test("list items open the same detail as the calendar, in the email-link order", () => {
  assert.equal(findSubject(calendar, { bookingId: "invited" }).kind, "invitation");
  // A meeting I organize opens as mine, not as its calendar event.
  assert.equal(findSubject(calendar, { bookingId: "mine" }).kind, "organizing");
  assert.equal(findSubject(calendar, { bookingId: "joined" }).event.id, "joined-event");
  // One occurrence of a series, matched by its start in any ISO spelling.
  const occurrence = findSubject(calendar, { eventId: "weekly", at: "2026-11-30T09:00:00+08:00" });
  assert.equal(occurrence.event.startsAt, at);
  assert.equal(findSubject(calendar, { eventId: "weekly", at: "2026-12-07T01:00:00Z" }), null);
  assert.equal(findSubject(calendar, { bookingId: "gone" }), null);
  assert.equal(findSubject(calendar, {}), null);
});

test("an item off screen loads the calendar around its own time, at most a week", () => {
  assert.deepEqual(subjectWindow({ at }), {
    startsAt: at,
    endsAt: "2026-11-30T01:01:00.000Z",
  });
  assert.deepEqual(subjectWindow({ startsAt: at, endsAt: "2026-11-30T02:00:00.000Z" }), {
    startsAt: at,
    endsAt: "2026-11-30T02:00:00.000Z",
  });
  assert.equal(
    subjectWindow({ startsAt: at, endsAt: "2027-01-30T02:00:00.000Z" }).endsAt,
    "2026-11-30T01:01:00.000Z",
  );
  assert.equal(subjectWindow({ bookingId: "x" }), null);
  assert.equal(subjectWindow({ at: "not a date" }), null);
});
