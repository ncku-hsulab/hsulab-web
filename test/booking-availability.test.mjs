import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bookableRanges,
  defaultBookingPolicy,
  expandWeeklyRules,
  freeBookingRanges,
  intersectRanges,
} from "../src/features/booking/lib/booking-availability.ts";

const range = (start, end, day = "2026-10-02") => ({
  startsAt: new Date(`${day}T${start}:00.000Z`),
  endsAt: new Date(`${day}T${end}:00.000Z`),
});
const iso = (ranges) => ranges.map((r) => [r.startsAt.toISOString(), r.endsAt.toISOString()]);
// Far enough before the window that notice and horizon never interfere.
const now = new Date("2026-10-01T00:00:00.000Z");
const open = ({ policy, ...overrides } = {}) => ({
  now,
  rules: [],
  extras: [],
  timeOff: [],
  busy: [],
  ...overrides,
  policy: { ...defaultBookingPolicy, timeZone: "UTC", minNoticeMinutes: 0, ...policy },
});

test("no weekly hours or extra slots means default open, minus busy periods", () => {
  const window = range("09:00", "12:00");
  assert.deepEqual(bookableRanges(open({ window })), [window]);
  assert.deepEqual(bookableRanges(open({ window, busy: [range("10:00", "11:00")] })), [
    range("09:00", "10:00"),
    range("11:00", "12:00"),
  ]);
  assert.deepEqual(bookableRanges(open({ window, busy: [window] })), []);
});

test("extra slots restrict the window and still subtract busy time", () => {
  const window = range("09:00", "12:00");
  assert.deepEqual(
    bookableRanges(
      open({ window, extras: [range("10:00", "13:00")], busy: [range("11:00", "11:30")] }),
    ),
    [range("10:00", "11:00"), range("11:30", "12:00")],
  );
  assert.deepEqual(bookableRanges(open({ window, extras: [range("14:00", "15:00")] })), []);
});

test("weekly hours follow the member's time zone and combine with extra slots", () => {
  // Friday 2 Oct 2026; 09:00–12:00 Taipei is 01:00–04:00 UTC.
  const window = range("00:00", "23:59");
  const rules = [{ weekday: 5, startMinute: 9 * 60, endMinute: 12 * 60 }];
  const policy = { timeZone: "Asia/Taipei" };
  assert.deepEqual(iso(bookableRanges(open({ window, rules, policy }))), [
    ["2026-10-02T01:00:00.000Z", "2026-10-02T04:00:00.000Z"],
  ]);
  assert.deepEqual(
    iso(bookableRanges(open({ window, rules, policy, extras: [range("08:00", "09:00")] }))),
    [
      ["2026-10-02T01:00:00.000Z", "2026-10-02T04:00:00.000Z"],
      ["2026-10-02T08:00:00.000Z", "2026-10-02T09:00:00.000Z"],
    ],
  );
  // Another weekday in the rule set contributes nothing to this Friday.
  assert.deepEqual(
    bookableRanges(open({ window, rules: [{ weekday: 1, startMinute: 0, endMinute: 1440 }] })),
    [],
  );
});

test("time off, buffers, notice, horizon and pausing all remove time", () => {
  const window = range("09:00", "17:00");
  assert.deepEqual(bookableRanges(open({ window, timeOff: [range("00:00", "23:00")] })), []);
  assert.deepEqual(
    bookableRanges(
      open({ window, busy: [range("12:00", "13:00")], policy: { bufferMinutes: 30 } }),
    ),
    [range("09:00", "11:30"), range("13:30", "17:00")],
  );
  assert.deepEqual(
    bookableRanges(
      open({
        window,
        now: new Date("2026-10-02T09:00:00.000Z"),
        policy: { minNoticeMinutes: 120 },
      }),
    ),
    [range("11:00", "17:00")],
  );
  assert.deepEqual(
    bookableRanges(
      open({ window, now: new Date("2026-09-01T00:00:00.000Z"), policy: { maxDaysAhead: 7 } }),
    ),
    [],
  );
  assert.deepEqual(bookableRanges(open({ window, policy: { accepting: false } })), []);
});

test("weekly hours keep their local time across a DST change", () => {
  // New York leaves DST on 1 Nov 2026: 09:00 local is 13:00 UTC before, 14:00 UTC after.
  const ranges = expandWeeklyRules(
    [0, 1].map((weekday) => ({ weekday, startMinute: 540, endMinute: 600 })),
    { startsAt: new Date("2026-10-31T00:00:00Z"), endsAt: new Date("2026-11-03T00:00:00Z") },
    "America/New_York",
  );
  assert.deepEqual(iso(ranges), [
    ["2026-11-01T14:00:00.000Z", "2026-11-01T15:00:00.000Z"],
    ["2026-11-02T14:00:00.000Z", "2026-11-02T15:00:00.000Z"],
  ]);
});

test("a group can only meet when everyone is free", () => {
  assert.deepEqual(
    intersectRanges([
      [range("09:00", "12:00"), range("14:00", "17:00")],
      [range("10:00", "15:00")],
      [range("08:00", "11:00"), range("14:30", "18:00")],
    ]),
    [range("10:00", "11:00"), range("14:30", "15:00")],
  );
  assert.deepEqual(intersectRanges([[range("09:00", "10:00")], []]), []);
});

test("busy periods from either participant are removed without exposing event details", () => {
  const free = freeBookingRanges(range("09:00", "12:00"), [
    range("11:00", "11:30"),
    range("08:30", "09:30"),
    range("09:15", "10:00"),
    range("12:00", "13:00"),
  ]);
  assert.deepEqual(iso(free), [
    ["2026-10-02T10:00:00.000Z", "2026-10-02T11:00:00.000Z"],
    ["2026-10-02T11:30:00.000Z", "2026-10-02T12:00:00.000Z"],
  ]);
  assert.deepEqual(freeBookingRanges(range("09:00", "10:00"), [range("08:00", "11:00")]), []);
});
