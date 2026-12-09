import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import pg from "pg";

// The unified-notifications migration carries every old outbox row and booking switch over.
// It runs on a fresh database built from the migrations before it, never the dev database.
const originalUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(originalUrl.hostname));
assert.equal(originalUrl.port, testDbPort);
const name = `notify_migration_${randomUUID().replaceAll("-", "")}`;
const admin = new pg.Client({ connectionString: originalUrl.href });
await admin.connect();
await admin.query(`CREATE DATABASE "${name}"`);
const url = new URL(originalUrl);
url.pathname = `/${name}`;
const client = new pg.Client({ connectionString: url.href });
await client.connect();
after(async () => {
  try {
    await client.end();
    await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
});

const migrations = join(import.meta.dirname, "../prisma/migrations");
const target = "202611280001_unified_notifications";
const steps = readdirSync(migrations, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const run = (step) => client.query(readFileSync(join(migrations, step, "migration.sql"), "utf8"));

test("existing outbox rows and booking switches move into the new tables unchanged", async () => {
  for (const step of steps.filter((step) => step < target)) await run(step);

  const ids = { organizer: randomUUID(), invitee: randomUUID(), plain: randomUUID() };
  for (const [key, id] of Object.entries(ids))
    await client.query(
      `INSERT INTO "Member" (id, "displayName", "updatedAt") VALUES ($1, $2, now())`,
      [id, `Migration ${key}`],
    );
  const booking = randomUUID();
  const startsAt = new Date(Date.now() + 3 * 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);
  await client.query(
    `INSERT INTO "Booking" (id, "requestKey", "requesterId", purpose, location, "startsAt",
       "endsAt", "timeZone", "expiresAt", "icsUid", "updatedAt")
     VALUES ($1, $2, $3, 'Group meeting', 'Room 92A', $4, $5, 'Asia/Taipei', $6,
       gen_random_uuid()::text, now())`,
    [booking, randomUUID(), ids.organizer, startsAt, endsAt, new Date(Date.now() + 86_400_000)],
  );
  const live = randomUUID();
  const gone = randomUUID();
  await client.query(
    `INSERT INTO "MemberEvent" (id, "memberId", title, location, "startsAt", "endsAt", "timeZone",
       status, "allDay", "icsUid", "updatedAt")
     VALUES ($1, $3, 'Seminar', NULL, $4, $5, 'Asia/Taipei', 'CONFIRMED', false,
              gen_random_uuid()::text, now()),
            ($2, $3, 'Removed', NULL, $4, $5, 'Asia/Taipei', 'CANCELED', true,
              gen_random_uuid()::text, now())`,
    [live, gone, ids.invitee, startsAt, endsAt],
  );
  const created = new Date(Date.now() - 3_600_000);
  const sentAt = new Date(Date.now() - 1_800_000);
  const readAt = new Date(Date.now() - 600_000);
  const rows = [
    // id, booking, event, occurrenceAt/End, actor, recipient, kind, dedupeKey
    [
      "o-requested",
      booking,
      null,
      null,
      null,
      ids.organizer,
      ids.invitee,
      "REQUESTED",
      `${booking}:requested:${ids.invitee}`,
    ],
    [
      "o-left",
      booking,
      null,
      null,
      null,
      ids.invitee,
      ids.organizer,
      "RESPONDED",
      `${booking}:left:${ids.invitee}:${ids.organizer}`,
    ],
    [
      "o-confirmed",
      booking,
      null,
      null,
      null,
      "",
      ids.organizer,
      "CONFIRMED",
      `${booking}:confirmed:${ids.organizer}`,
    ],
    [
      "o-reminder",
      null,
      live,
      startsAt,
      endsAt,
      null,
      ids.invitee,
      "REMINDER",
      `${live}:${startsAt.getTime()}:reminder:15`,
    ],
    [
      "o-deleted",
      null,
      gone,
      startsAt,
      endsAt,
      null,
      ids.invitee,
      "REMINDER",
      `${gone}:${startsAt.getTime()}:reminder:-540`,
    ],
  ];
  for (const [
    id,
    bookingId,
    eventId,
    occurrenceAt,
    occurrenceEnd,
    actorId,
    recipientId,
    kind,
    dedupeKey,
  ] of rows)
    await client.query(
      `INSERT INTO "NotificationOutbox" (id, "bookingId", "eventId", "occurrenceAt", "occurrenceEnd",
         "actorId", "recipientId", kind, "dedupeKey", "createdAt", "sentAt", "emailState",
         "emailAttempts", "emailNextAt", "pushState", "pushAttempts", "pushNextAt", "pushSentAt",
         "readAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 2, $14, NULL, $16)`,
      [
        id,
        bookingId,
        eventId,
        occurrenceAt,
        occurrenceEnd,
        actorId,
        recipientId,
        kind,
        dedupeKey,
        created,
        id === "o-requested" ? sentAt : null,
        id === "o-requested" ? "SENT" : "PENDING",
        id === "o-requested" ? 1 : 0,
        new Date(Date.now() + 300_000),
        id === "o-left" ? "FAILED" : "PENDING",
        id === "o-requested" ? readAt : null,
      ],
    );
  await client.query(
    `INSERT INTO "NotificationPreference" ("memberId", "emailRequests", "emailUpdates",
       "emailReminders", "pushRequests", "pushUpdates", "pushReminders", "updatedAt")
     VALUES ($1, false, true, true, true, false, true, now())`,
    [ids.invitee],
  );

  await run(target);

  const { rows: notifications } = await client.query(`SELECT * FROM "Notification" ORDER BY id`);
  assert.equal(notifications.length, 5, "every outbox row survives");
  const byId = Object.fromEntries(notifications.map((row) => [row.id, row]));
  const requested = byId["o-requested"];
  assert.equal(requested.topic, "booking.requested");
  assert.equal(requested.category, "invitation");
  assert.equal(requested.subjectType, "booking");
  assert.equal(requested.subjectId, booking);
  assert.equal(requested.recipientId, ids.invitee);
  assert.equal(requested.actorId, ids.organizer);
  assert.equal(requested.url, `/workspace/calendar?booking=${booking}`);
  assert.equal(requested.dedupeKey, `${booking}:requested:${ids.invitee}`, "keys are kept");
  assert.equal(requested.createdAt.getTime(), created.getTime());
  assert.equal(requested.readAt.getTime(), readAt.getTime(), "read state is kept");
  assert.equal(requested.activeUntil.getTime(), endsAt.getTime());
  assert.deepEqual(requested.data, {
    title: "Group meeting",
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    location: "Room 92A",
    organizerId: ids.organizer,
  });
  assert.equal(byId["o-left"].topic, "booking.responded");
  assert.equal(byId["o-left"].category, "booking");
  assert.equal(byId["o-left"].data.response, "left");
  assert.equal(byId["o-confirmed"].actorId, null, "an empty actor becomes none");
  const reminder = byId["o-reminder"];
  assert.equal(reminder.topic, "reminder.event");
  assert.equal(reminder.category, "reminder");
  assert.equal(reminder.subjectType, "event");
  assert.equal(reminder.subjectId, live);
  assert.equal(reminder.data.minutes, 15);
  assert.equal(reminder.data.startsAt, startsAt.toISOString());
  assert.equal(reminder.data.allDay, false);
  assert.equal(reminder.dedupeKey, `${live}:${startsAt.getTime()}:reminder:15:${ids.invitee}`);
  assert.equal(
    reminder.url,
    `/workspace/calendar?event=${live}&at=${encodeURIComponent(startsAt.toISOString())}`,
  );
  assert.equal(reminder.archivedAt, null);
  assert.ok(byId["o-deleted"].archivedAt, "a deleted event's reminder stays out of the inbox");
  assert.equal(byId["o-deleted"].data.minutes, -540);

  const { rows: deliveries } = await client.query(
    `SELECT * FROM "NotificationDelivery" ORDER BY "notificationId", channel`,
  );
  assert.equal(deliveries.length, 10, "both channels of every row");
  const delivery = (id, channel) =>
    deliveries.find((row) => row.notificationId === id && row.channel === channel);
  assert.equal(delivery("o-requested", "EMAIL").state, "SENT");
  assert.equal(delivery("o-requested", "EMAIL").attempts, 1);
  assert.equal(delivery("o-requested", "EMAIL").sentAt.getTime(), sentAt.getTime());
  assert.equal(delivery("o-requested", "PUSH").attempts, 2);
  assert.equal(delivery("o-left", "PUSH").state, "FAILED");
  assert.equal(delivery("o-reminder", "EMAIL").state, "PENDING");

  const { rows: preferences } = await client.query(
    `SELECT category, channel, enabled FROM "NotificationPreference" WHERE "memberId" = $1
     ORDER BY channel, category`,
    [ids.invitee],
  );
  assert.deepEqual(
    preferences.map((row) => `${row.channel}:${row.category}:${row.enabled}`),
    [
      "EMAIL:booking:true",
      "EMAIL:invitation:false",
      "EMAIL:reminder:true",
      "PUSH:booking:false",
      "PUSH:invitation:true",
      "PUSH:reminder:true",
    ],
  );
  const { rows: tables } = await client.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public'
       AND tablename IN ('NotificationOutbox', '_LegacyNotificationPreference')`,
  );
  assert.deepEqual(tables, [], "the old tables are gone");
  const { rows: settings } = await client.query(
    `SELECT "weekStart", "defaultMeetingMinutes", "defaultAlertMinutes" FROM "BookingSettings"`,
  );
  assert.deepEqual(settings, []);

  // What moved over renders with today's topics.
  const { renderStored } = await import("../src/features/notifications/server/catalog.server.ts");
  for (const row of notifications)
    assert.ok(
      renderStored(row, { recipientId: row.recipientId, timeZone: "Asia/Taipei", actorName: null }),
      `${row.id} renders`,
    );
});
