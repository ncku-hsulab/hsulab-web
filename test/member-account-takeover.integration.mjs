import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { websiteDb } from "../src/server/db.server.ts";
import {
  LinkedElsewhere,
  linkAccount,
  previewTakeover,
} from "../src/features/members/server/member-account-merge.server.ts";

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1", "takeover fixtures require the isolated local database");
assert.equal(url.port, testDbPort);
const db = websiteDb();
const issuer = "https://takeover.invalid";
const admin = { issuer, subject: randomUUID(), memberId: randomUUID() };
const members = new Set();
const bookings = new Set();
const publications = new Set();

async function member(data = {}) {
  const row = await db.member.create({ data: { displayName: "張宏宇", ...data } });
  members.add(row.id);
  return row;
}
const linked = (subject = randomUUID()) => ({ centralIssuer: issuer, centralSubject: subject });
async function booking(requesterId) {
  const startsAt = new Date(Date.now() + 86_400_000);
  const row = await db.booking.create({
    data: {
      requestKey: randomUUID(),
      requesterId,
      purpose: "Takeover fixture",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 1_800_000),
      timeZone: "Asia/Taipei",
      expiresAt: new Date(startsAt.getTime() - 3_600_000),
    },
  });
  bookings.add(row.id);
  return row;
}
const preview = (targetId, holderId) =>
  db.$transaction((tx) => previewTakeover(tx, { targetId, holderId }));

after(async () => {
  const ids = [...members];
  const bookingIds = [...bookings];
  await db.notification.deleteMany({ where: { recipientId: { in: ids } } });
  await db.memberEvent.deleteMany({ where: { memberId: { in: ids } } });
  await db.bookingParticipant.deleteMany({ where: { bookingId: { in: bookingIds } } });
  await db.booking.deleteMany({ where: { id: { in: bookingIds } } });
  await db.publicationAuthor.deleteMany({ where: { memberId: { in: ids } } });
  await db.publication.deleteMany({ where: { id: { in: [...publications] } } });
  await db.contentAudit.deleteMany({ where: { kind: "member", contentId: { in: ids } } });
  await db.member.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

test("binding an account held by another profile reports it instead of a generic failure", async () => {
  const subject = randomUUID();
  await member(linked(subject));
  const curated = await member({ isListed: true });
  await assert.rejects(
    linkAccount(admin, { id: curated.id, version: curated.version, subject }),
    LinkedElsewhere,
  );
});

test("taking over moves the login profile's activity and deletes it", async () => {
  const subject = randomUUID();
  const curated = await member({ isListed: true, title: "博士生" });
  const auto = await member({
    ...linked(subject),
    bio: "自己寫的介紹",
    notificationEmail: "zhang@example.test",
    notificationEmailObservedAt: new Date(),
  });
  const other = await member();
  const requested = await booking(auto.id);
  const invited = await booking(other.id);
  await db.bookingParticipant.create({
    data: {
      bookingId: invited.id,
      memberId: auto.id,
      invitedById: other.id,
      expiresAt: invited.expiresAt,
    },
  });
  await db.availabilityRule.create({
    data: { memberId: auto.id, weekday: 1, startMinute: 540, endMinute: 600 },
  });
  await db.notificationPreference.create({
    data: { memberId: auto.id, category: "booking", channel: "EMAIL", enabled: false },
  });
  await db.notificationSettings.create({
    data: { memberId: auto.id, quietStart: 1320, quietEnd: 420 },
  });
  await db.notificationPreference.create({
    data: { memberId: curated.id, category: "booking", channel: "EMAIL", enabled: true },
  });
  await db.pushSubscription.create({
    data: {
      memberId: auto.id,
      endpoint: `https://push.invalid/${randomUUID()}`,
      p256dh: "key",
      auth: "auth",
      label: "iPhone",
    },
  });

  const plan = await preview(curated.id, auto.id);
  assert.equal(plan.shared, 0);
  assert.equal(plan.moves.bookings, 2);
  assert.equal(plan.moves.availability, 1);
  assert.equal(plan.moves.devices, 1);
  assert.deepEqual(plan.replaced, ["notificationPreference"]);
  assert.deepEqual(plan.discardedProfile, ["自介"]);

  const result = await linkAccount(admin, {
    id: curated.id,
    version: curated.version,
    subject,
    takeover: { holderId: auto.id, holderVersion: auto.version },
  });
  assert.equal(result.version, curated.version + 1);

  assert.equal(await db.member.findUnique({ where: { id: auto.id } }), null);
  const kept = await db.member.findUniqueOrThrow({ where: { id: curated.id } });
  assert.equal(kept.centralSubject, subject);
  assert.equal(kept.title, "博士生", "the curated profile is not overwritten");
  assert.equal(kept.bio, null);
  assert.equal(kept.notificationEmail, "zhang@example.test");
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: requested.id } })).requesterId,
    curated.id,
  );
  assert.equal(await db.bookingParticipant.count({ where: { memberId: curated.id } }), 1);
  assert.equal(await db.availabilityRule.count({ where: { memberId: curated.id } }), 1);
  assert.equal(await db.pushSubscription.count({ where: { memberId: curated.id } }), 1);
  const preferences = await db.notificationPreference.findMany({
    where: { memberId: curated.id },
  });
  assert.deepEqual(
    preferences.map((row) => [row.category, row.channel, row.enabled]),
    [["booking", "EMAIL", true]],
    "the kept profile's own settings win",
  );
  assert.equal(
    await db.notificationSettings.count({ where: { memberId: { in: [curated.id, auto.id] } } }),
    0,
    "the other profile's quiet hours go with its replaced notification settings",
  );
  const audit = await db.contentAudit.findMany({
    where: { kind: "member", contentId: { in: [curated.id, auto.id] } },
    select: { action: true, contentId: true },
  });
  assert.deepEqual(audit.map((entry) => entry.action).sort(), ["merge-account", "merged-away"]);
  await db.pushSubscription.deleteMany({ where: { memberId: curated.id } });
  await db.availabilityRule.deleteMany({ where: { memberId: curated.id } });
  await db.notificationPreference.deleteMany({ where: { memberId: curated.id } });
});

const take = (target, holder) =>
  linkAccount(admin, {
    id: target.id,
    version: target.version,
    subject: holder.centralSubject,
    takeover: { holderId: holder.id, holderVersion: holder.version },
  });

test("a listed holder with photos and bylines is merged, not refused", async () => {
  const target = await member();
  const holder = await member({ ...linked(), isListed: true, avatarUpdatedAt: new Date() });
  const [solo, both] = await Promise.all(
    ["Solo", "Both"].map(async (title) => {
      const work = await db.publication.create({
        data: { title, type: "PROJECT", year: 2026, venue: "Local" },
      });
      publications.add(work.id);
      return work;
    }),
  );
  await db.publicationAuthor.createMany({
    data: [
      { publicationId: solo.id, memberId: holder.id, position: 1 },
      { publicationId: both.id, memberId: holder.id, position: 1 },
      { publicationId: both.id, memberId: target.id, position: 2 },
    ],
  });
  const plan = await preview(target.id, holder.id);
  assert.equal(plan.moves.bylines, 2);
  assert.deepEqual(plan.photos, ["avatar"]);
  await take(target, holder);
  assert.equal(await db.member.findUnique({ where: { id: holder.id } }), null);
  const bylines = await db.publicationAuthor.findMany({
    where: { publicationId: { in: [solo.id, both.id] } },
    select: { publicationId: true, memberId: true },
  });
  assert.deepEqual(
    bylines.map((row) => [row.publicationId === solo.id ? "solo" : "both", row.memberId]).sort(),
    [
      ["both", target.id],
      ["solo", target.id],
    ],
  );
});

test("bookings both profiles are in collapse into one", async () => {
  const target = await member();
  const holder = await member(linked());
  // Target organizes; holder was invited and has the confirmed calendar entry.
  const organized = await booking(target.id);
  await db.bookingParticipant.create({
    data: {
      bookingId: organized.id,
      memberId: holder.id,
      invitedById: target.id,
      expiresAt: organized.expiresAt,
    },
  });
  const entry = (memberId, bookingId, hour) =>
    db.memberEvent.create({
      data: {
        memberId,
        bookingId,
        startsAt: new Date(Date.UTC(2032, 0, 1, hour)),
        endsAt: new Date(Date.UTC(2032, 0, 1, hour, 30)),
        timeZone: "UTC",
      },
    });
  await entry(target.id, organized.id, 1);
  await entry(holder.id, organized.id, 1);
  // Holder organizes; target was invited.
  const invited = await booking(holder.id);
  await db.bookingParticipant.create({
    data: {
      bookingId: invited.id,
      memberId: target.id,
      invitedById: holder.id,
      expiresAt: invited.expiresAt,
    },
  });
  assert.equal((await preview(target.id, holder.id)).shared, 2);
  await take(target, holder);
  assert.deepEqual(
    await db.bookingParticipant.findMany({
      where: { bookingId: { in: [organized.id, invited.id] } },
    }),
    [],
    "nobody is invited to their own booking",
  );
  assert.equal(
    (await db.booking.findUniqueOrThrow({ where: { id: invited.id } })).requesterId,
    target.id,
  );
  assert.equal(await db.memberEvent.count({ where: { bookingId: organized.id } }), 1);
});

test("a stale preview cannot take over a changed profile", async () => {
  const subject = randomUUID();
  const target = await member();
  const holder = await member(linked(subject));
  await db.member.update({ where: { id: holder.id }, data: { version: { increment: 1 } } });
  await assert.rejects(
    linkAccount(admin, {
      id: target.id,
      version: target.version,
      subject,
      takeover: { holderId: holder.id, holderVersion: holder.version },
    }),
    (error) => error.code === "CONFLICT",
  );
  await assert.rejects(
    linkAccount(admin, {
      id: target.id,
      version: target.version,
      subject: randomUUID(),
      takeover: { holderId: holder.id, holderVersion: holder.version + 1 },
    }),
    (error) => error.code === "CONFLICT",
  );
  assert.equal(
    (await db.member.findUniqueOrThrow({ where: { id: target.id } })).centralSubject,
    null,
  );
});
