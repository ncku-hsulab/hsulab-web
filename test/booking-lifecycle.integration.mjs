import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { testDbPort } from "./local-db.mjs";
import { websiteDb } from "../src/server/db.server.ts";
import {
  requestBooking,
  acceptBooking,
  serializable,
} from "../src/features/booking/server/booking.server.ts";
import { reminderTopic } from "../src/features/booking/server/booking-topics.ts";
import { notify } from "../src/features/notifications/server/notify.server.ts";
import { purgeMember } from "../src/features/members/server/member-purge.server.ts";

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.port, testDbPort);
const db = websiteDb();
const ids = [randomUUID(), randomUUID(), randomUUID()];
const [owner, leaving, other] = ids;

after(async () => {
  try {
    await db.notification.deleteMany({ where: { recipientId: { in: ids } } });
    await db.memberEvent.deleteMany({ where: { memberId: { in: ids } } });
    await db.bookingParticipant.deleteMany({ where: { memberId: { in: ids } } });
    await db.booking.deleteMany({ where: { requesterId: owner } });
    await db.member.deleteMany({ where: { id: { in: ids } } });
  } finally {
    await db.$disconnect();
  }
});

test("purging an invitee cancels only meetings losing their last acceptance and retires reminders", async () => {
  await db.member.createMany({ data: ids.map((id) => ({ id, displayName: "Purge fixture" })) });
  const member = await db.member.findUniqueOrThrow({ where: { id: leaving } });
  const hour = 3600000;
  const request = async (offset, participantIds) => {
    const meeting = await requestBooking({
      requesterId: owner,
      participantIds,
      requestKey: randomUUID(),
      purpose: "Purge meeting",
      startsAt: new Date(Date.now() + offset * hour),
      endsAt: new Date(Date.now() + (offset + 1) * hour),
      expiresAt: new Date(Date.now() + hour),
      timeZone: "Asia/Taipei",
    });
    for (const memberId of participantIds) await acceptBooking({ bookingId: meeting.id, memberId });
    return meeting;
  };
  const solo = await request(48, [leaving]);
  const group = await request(50, [leaving, other]);
  const event = await db.memberEvent.findFirstOrThrow({
    where: { memberId: owner, bookingId: solo.id },
  });
  await db.$transaction((tx) =>
    notify(tx, reminderTopic, {
      recipients: [owner],
      subject: { type: "event", id: event.id },
      dedupeKey: event.id,
      data: {
        title: solo.purpose,
        startsAt: solo.startsAt.toISOString(),
        endsAt: solo.endsAt.toISOString(),
        minutes: 15,
        bookingId: solo.id,
      },
    }),
  );
  assert.equal(await serializable((tx) => purgeMember(tx, member)), true);
  const status = async (booking) =>
    (await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status;
  assert.equal(await status(solo), "CANCELED");
  assert.equal(await status(group), "CONFIRMED");
  assert.equal(
    await db.memberEvent.count({ where: { bookingId: solo.id, status: "CONFIRMED" } }),
    0,
  );
  assert.equal(
    await db.memberEvent.count({ where: { bookingId: group.id, status: "CONFIRMED" } }),
    2,
  );
  const reminder = await db.notification.findFirstOrThrow({
    where: { subjectId: event.id },
    include: { deliveries: true },
  });
  assert.ok(reminder.archivedAt);
  assert.ok(
    reminder.deliveries.length && reminder.deliveries.every((row) => row.state === "SKIPPED"),
  );
  assert.equal(
    await db.notification.count({
      where: { recipientId: owner, subjectId: solo.id, topic: "booking.canceled" },
    }),
    1,
  );
});
