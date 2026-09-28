import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bookableRanges,
  freeBookingRanges,
} from "../src/features/booking/lib/booking-availability.ts";

const range = (start, end) => ({
  startsAt: new Date(`2026-10-02T${start}:00.000Z`),
  endsAt: new Date(`2026-10-02T${end}:00.000Z`),
});

test("no explicit availability means default open, minus confirmed busy periods", () => {
  const window = range("09:00", "12:00");
  assert.deepEqual(bookableRanges(window, [], []), [window]);
  assert.deepEqual(bookableRanges(window, [], [range("10:00", "11:00")]), [
    range("09:00", "10:00"),
    range("11:00", "12:00"),
  ]);
  assert.deepEqual(bookableRanges(window, [], [window]), []);
});

test("optional active overrides restrict the window and still subtract busy time", () => {
  const window = range("09:00", "12:00");
  assert.deepEqual(bookableRanges(window, [range("10:00", "13:00")], [range("11:00", "11:30")]), [
    range("10:00", "11:00"),
    range("11:30", "12:00"),
  ]);
  assert.deepEqual(bookableRanges(window, [range("14:00", "15:00")], []), []);
  assert.deepEqual(bookableRanges(range("12:00", "09:00"), [], []), []);
});

test("busy periods from either participant are removed without exposing event details", () => {
  const free = freeBookingRanges(range("09:00", "12:00"), [
    range("11:00", "11:30"),
    range("08:30", "09:30"),
    range("09:15", "10:00"),
    range("12:00", "13:00"),
  ]);
  assert.deepEqual(
    free.map(({ startsAt, endsAt }) => [startsAt.toISOString(), endsAt.toISOString()]),
    [
      ["2026-10-02T10:00:00.000Z", "2026-10-02T11:00:00.000Z"],
      ["2026-10-02T11:30:00.000Z", "2026-10-02T12:00:00.000Z"],
    ],
  );
  assert.deepEqual(freeBookingRanges(range("09:00", "10:00"), [range("08:00", "11:00")]), []);
});
