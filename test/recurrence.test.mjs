import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatRecurrence,
  occurrences,
  parseRecurrence,
  seriesEnd,
} from "../src/features/booking/lib/recurrence.ts";
import { zonedInstant } from "../src/features/booking/lib/zoned-time.ts";

const starts = (list) => list.map((item) => item.startsAt.toISOString());

test("only the supported RRULE subset parses, and formatting round-trips", () => {
  const until = new Date("2026-12-31T15:59:59.000Z");
  const rule = { freq: "WEEKLY", interval: 2, until };
  assert.equal(formatRecurrence(rule), "FREQ=WEEKLY;INTERVAL=2;UNTIL=20261231T155959Z");
  assert.deepEqual(parseRecurrence(formatRecurrence(rule)), rule);
  assert.deepEqual(parseRecurrence("FREQ=DAILY;COUNT=3"), { freq: "DAILY", interval: 1, count: 3 });
  for (const bad of [
    "FREQ=HOURLY",
    "FREQ=WEEKLY;BYDAY=MO",
    "FREQ=DAILY;COUNT=2;UNTIL=20261231T000000Z",
    "FREQ=DAILY;INTERVAL=0",
    "FREQ=DAILY;FREQ=WEEKLY",
    "",
  ])
    assert.equal(parseRecurrence(bad), null, bad);
});

test("weekly series keep their local time across DST and honour COUNT and deletions", () => {
  // Monday 26 Oct 2026, 09:00–10:00 in New York (DST ends 1 Nov).
  const series = {
    startsAt: zonedInstant({ year: 2026, month: 10, day: 26 }, 540, "America/New_York"),
    endsAt: zonedInstant({ year: 2026, month: 10, day: 26 }, 600, "America/New_York"),
    timeZone: "America/New_York",
    recurrence: "FREQ=WEEKLY;COUNT=3",
  };
  const all = occurrences(series, new Date("2026-01-01Z"), new Date("2027-01-01Z"));
  assert.deepEqual(starts(all), [
    "2026-10-26T13:00:00.000Z",
    "2026-11-02T14:00:00.000Z",
    "2026-11-09T14:00:00.000Z",
  ]);
  assert.equal(all[1].endsAt.toISOString(), "2026-11-02T15:00:00.000Z");
  const skipped = occurrences(
    { ...series, exdates: [new Date("2026-11-02T14:00:00.000Z")] },
    new Date("2026-01-01Z"),
    new Date("2027-01-01Z"),
  );
  assert.equal(skipped.length, 2);
  assert.equal(seriesEnd(series).toISOString(), "2026-11-09T15:00:00.000Z");
});

test("monthly series skip months without that day; open series are windowed", () => {
  const series = {
    startsAt: new Date("2027-01-31T01:00:00.000Z"),
    endsAt: new Date("2027-01-31T02:00:00.000Z"),
    timeZone: "UTC",
    recurrence: "FREQ=MONTHLY",
  };
  assert.deepEqual(starts(occurrences(series, new Date("2027-01-01Z"), new Date("2027-06-01Z"))), [
    "2027-01-31T01:00:00.000Z",
    "2027-03-31T01:00:00.000Z",
    "2027-05-31T01:00:00.000Z",
  ]);
  assert.equal(seriesEnd(series), null);
  // A window far into an open daily series still finds its days.
  const daily = { ...series, recurrence: "FREQ=DAILY;INTERVAL=2" };
  assert.equal(occurrences(daily, new Date("2027-03-01Z"), new Date("2027-03-07Z")).length, 3);
});

test("all-day events span whole local days and a single event is just itself", () => {
  const day = { year: 2026, month: 10, day: 10 };
  const series = {
    startsAt: zonedInstant(day, 0, "Asia/Taipei"),
    endsAt: zonedInstant({ ...day, day: 11 }, 0, "Asia/Taipei"),
    timeZone: "Asia/Taipei",
    recurrence: "FREQ=YEARLY;UNTIL=20281231T000000Z",
  };
  const all = occurrences(series, new Date("2026-01-01Z"), new Date("2030-01-01Z"));
  assert.deepEqual(starts(all), [
    "2026-10-09T16:00:00.000Z",
    "2027-10-09T16:00:00.000Z",
    "2028-10-09T16:00:00.000Z",
  ]);
  const single = { ...series, recurrence: null };
  assert.equal(occurrences(single, new Date("2026-10-10Z"), new Date("2026-10-11Z")).length, 1);
  assert.equal(occurrences(single, new Date("2026-10-11Z"), new Date("2026-10-12Z")).length, 0);
});

test("windows far into a series match a walk from the first occurrence", () => {
  const rules = [
    "FREQ=DAILY",
    "FREQ=DAILY;INTERVAL=3",
    "FREQ=DAILY;COUNT=900",
    "FREQ=WEEKLY;INTERVAL=2",
    "FREQ=WEEKLY;COUNT=200",
    "FREQ=MONTHLY",
    "FREQ=MONTHLY;INTERVAL=5",
    "FREQ=MONTHLY;COUNT=40",
    "FREQ=YEARLY",
    "FREQ=YEARLY;INTERVAL=2;UNTIL=20400101T000000Z",
  ];
  const zones = ["UTC", "America/New_York", "Asia/Taipei", "Pacific/Kiritimati"];
  const firstDays = [
    { year: 2024, month: 1, day: 31 },
    { year: 2024, month: 2, day: 29 },
    { year: 2025, month: 3, day: 9 },
  ];
  const windows = [
    ["2024-01-01Z", "2024-03-01Z"],
    ["2026-11-01T05:00:00Z", "2026-11-09T05:00:00Z"],
    ["2027-02-27Z", "2027-03-02Z"],
    ["2031-12-30Z", "2032-03-02Z"],
  ];
  for (const recurrence of rules)
    for (const timeZone of zones)
      for (const first of firstDays)
        // Timed, overnight and multi-day spans.
        for (const [startMinute, spanMinutes] of [
          [540, 60],
          [1380, 120],
          [0, 3 * 1440],
        ]) {
          const startsAt = zonedInstant(first, startMinute, timeZone);
          const series = {
            startsAt,
            endsAt: new Date(startsAt.getTime() + spanMinutes * 60_000),
            timeZone,
            recurrence,
          };
          for (const [from, to] of windows.map((pair) => pair.map((value) => new Date(value)))) {
            const expected = occurrences(series, new Date(0), to, 100_000).filter(
              (item) => item.endsAt > from,
            );
            assert.deepEqual(
              starts(occurrences(series, from, to, 100_000)),
              starts(expected),
              `${recurrence} ${timeZone} ${JSON.stringify(first)} ${startMinute} ${from.toISOString()}`,
            );
          }
        }
});
