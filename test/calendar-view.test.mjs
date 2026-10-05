import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addMonths,
  alertLabel,
  layoutDay,
  monthGrid,
  recurrenceLabel,
  startOfWeek,
  viewWindow,
} from "../src/features/booking/lib/calendar-view.ts";

test("weeks start on Monday and a month view always shows six weeks", () => {
  assert.equal(startOfWeek("2026-10-04"), "2026-09-28", "Sunday belongs to the week before");
  assert.equal(startOfWeek("2026-10-05"), "2026-10-05");
  const grid = monthGrid("2026-10-15");
  assert.equal(grid.length, 42);
  assert.equal(grid[0], "2026-09-28");
  assert.equal(grid.at(-1), "2026-11-08");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28", "end of month clamps");
  const week = viewWindow("week", "2026-10-07");
  assert.equal(week.days.length, 7);
  assert.equal(week.endsAt.getTime() - week.startsAt.getTime(), 7 * 86_400_000);
});

test("overlapping events share columns per cluster, as in Apple Calendar", () => {
  const at = (h, m = 0) => new Date(2026, 9, 6, h, m).toISOString();
  const placed = layoutDay(
    [
      { key: "a", startsAt: at(9), endsAt: at(10) },
      { key: "b", startsAt: at(9, 30), endsAt: at(11) },
      { key: "c", startsAt: at(10), endsAt: at(10, 30) },
      { key: "d", startsAt: at(14), endsAt: at(15) },
    ],
    "2026-10-06",
  );
  const by = Object.fromEntries(placed.map((entry) => [entry.item.key, entry]));
  assert.deepEqual([by.a.column, by.b.column, by.c.column], [0, 1, 0], "c reuses a's column");
  assert.equal(by.a.columns, 2);
  assert.equal(by.d.columns, 1, "a later, separate event gets the full width");
  assert.equal(by.d.top, 14 / 24);
});

test("repeat and alert labels read like the iPhone menus", () => {
  assert.equal(recurrenceLabel(null), "永不");
  assert.equal(recurrenceLabel("FREQ=WEEKLY;INTERVAL=2"), "每兩週");
  assert.equal(recurrenceLabel("FREQ=DAILY;COUNT=5"), "每天，共 5 次");
  assert.equal(recurrenceLabel("FREQ=MONTHLY;UNTIL=20261231T155959Z"), "每月，至 12月31日");
  assert.equal(alertLabel(15, false), "15 分鐘前");
  assert.equal(alertLabel(120, false), "2 小時前");
  assert.equal(alertLabel(-540, true), "活動當天（上午 9:00）");
});
