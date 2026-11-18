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
assert.equal(url.port, "55433");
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
  await db.notificationOutbox.deleteMany({ where: { recipientId: { in: ids } } });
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
  await db.notificationPreference.create({ data: { memberId: auto.id, emailUpdates: false } });
  await db.notificationPreference.create({ data: { memberId: curated.id } });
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
  assert.deepEqual(plan.blockers, []);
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
  const preference = await db.notificationPreference.findUniqueOrThrow({
    where: { memberId: curated.id },
  });
  assert.equal(preference.emailUpdates, true, "the kept profile's own settings win");
  const audit = await db.contentAudit.findMany({
    where: { kind: "member", contentId: { in: [curated.id, auto.id] } },
    select: { action: true, contentId: true },
  });
  assert.deepEqual(audit.map((entry) => entry.action).sort(), ["merge-account", "merged-away"]);
  await db.pushSubscription.deleteMany({ where: { memberId: curated.id } });
  await db.availabilityRule.deleteMany({ where: { memberId: curated.id } });
  await db.notificationPreference.deleteMany({ where: { memberId: curated.id } });
});

test("curated content on the holder blocks a takeover", async () => {
  const target = await member();
  const listed = await member({ ...linked(), isListed: true });
  assert.deepEqual((await preview(target.id, listed.id)).blockers, ["listed"]);

  const author = await member(linked());
  const work = await db.publication.create({
    data: { title: "Fixture", type: "PROJECT", year: 2026, venue: "Local" },
  });
  publications.add(work.id);
  await db.publicationAuthor.create({
    data: { publicationId: work.id, memberId: author.id, position: 1 },
  });
  const photo = await member({ ...linked(), avatarUpdatedAt: new Date() });
  assert.deepEqual((await preview(target.id, author.id)).blockers, ["authorships"]);
  assert.deepEqual((await preview(target.id, photo.id)).blockers, ["photos"]);

  await assert.rejects(
    linkAccount(admin, {
      id: target.id,
      version: target.version,
      subject: listed.centralSubject,
      takeover: { holderId: listed.id, holderVersion: listed.version },
    }),
    (error) => error.code === "CONFLICT",
  );
  assert.ok(await db.member.findUnique({ where: { id: listed.id } }), "nothing was deleted");
});

test("a booking both profiles are in blocks the takeover", async () => {
  const target = await member();
  const holder = await member(linked());
  const shared = await booking(target.id);
  await db.bookingParticipant.createMany({
    data: [target.id, holder.id].map((memberId) => ({
      bookingId: shared.id,
      memberId,
      invitedById: target.id,
      expiresAt: shared.expiresAt,
    })),
  });
  assert.deepEqual((await preview(target.id, holder.id)).blockers, ["shared-booking"]);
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
