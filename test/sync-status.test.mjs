import assert from "node:assert/strict";
import { test } from "node:test";
import { feedStatus, notificationStatus } from "../src/features/notifications/lib/sync-status.ts";

// The matrix rows: invitations, booking updates, reminders.
const row = (email, push) => ({ channels: { inbox: true, email, push } });
const matrix = ({ email = [], push = [] } = {}) =>
  [0, 1, 2].map((index) => row(email.includes(index), push.includes(index)));

test("the subscription line says whether a calendar has fetched it", () => {
  assert.equal(feedStatus(undefined), null, "still loading");
  assert.deepEqual(feedStatus(null), { text: "未訂閱", on: false });
  assert.equal(feedStatus({ path: "/f.ics", lastReadAt: null }).on, false);
  const read = feedStatus({ path: "/f.ics", lastReadAt: "2026-11-27T06:03:00.000Z" });
  assert.equal(read.on, true);
  assert.match(read.text, /^已訂閱，最近同步 /);
});

test("the notification line counts only channels that can deliver", () => {
  const base = { email: "a•••@hsulab.net", emailAvailable: true, devices: [] };
  assert.equal(notificationStatus(null), null);
  assert.equal(notificationStatus({ ...base, matrix: matrix() }).on, false);
  assert.deepEqual(notificationStatus({ ...base, matrix: matrix({ email: [1] }) }), {
    text: "Email 開啟，推播未開啟",
    on: true,
  });
  assert.equal(
    notificationStatus({
      ...base,
      emailAvailable: false,
      matrix: matrix({ email: [1] }),
    }).on,
    false,
    "mail is not configured here",
  );
  assert.equal(
    notificationStatus({ ...base, matrix: matrix({ push: [0] }) }).on,
    false,
    "push switched on without any device",
  );
  assert.deepEqual(
    notificationStatus({
      ...base,
      devices: [{}, {}],
      matrix: matrix({ email: [0], push: [0] }),
    }),
    { text: "Email 與推播開啟（2 台裝置）", on: true },
  );
});
