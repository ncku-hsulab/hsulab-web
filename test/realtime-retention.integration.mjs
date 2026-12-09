import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { websiteDb } from "../src/server/db.server.ts";
import { pruneRealtimeEvents } from "../src/server/retention.server.ts";

const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(dbUrl.hostname));
assert.equal(dbUrl.port, testDbPort, "fixture writes are restricted to the local/CI website DB");
const db = websiteDb();
const kind = `retention-${Date.now()}`;

after(async () => {
  await db.realtimeEvent.deleteMany({ where: { kind } });
  await db.$disconnect();
});

test("realtime events older than 15 minutes go, in capped batches", async () => {
  // A fixed clock far ahead, so only this test's rows (and older) are past the window.
  const now = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const ago = (minutes) => new Date(now.getTime() - minutes * 60_000);
  await db.realtimeEvent.createMany({
    data: [40, 30, 20, 16, 14, 1].map((minutes) => ({
      kind,
      memberIds: ["member"],
      data: { minutes },
      createdAt: ago(minutes),
    })),
  });
  const limits = { batchRows: 1, maxBatches: 2, pauseMs: 0 };
  const removedFirst = await pruneRealtimeEvents(now, limits);
  assert.equal(removedFirst, 2, "one run stops at its cap");
  while ((await pruneRealtimeEvents(now, limits)) > 0);
  assert.deepEqual(
    (await db.realtimeEvent.findMany({ where: { kind }, orderBy: { id: "asc" } })).map(
      (row) => row.data.minutes,
    ),
    [14, 1],
    "the resume window stays",
  );
});
