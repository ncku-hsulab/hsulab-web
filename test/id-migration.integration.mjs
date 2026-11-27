import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import pg from "pg";

// Runs the id rewrite and slug backfill on a throwaway database built from every migration,
// with rows shaped like production's (import codes, UUIDs, derived ids). DATABASE_URL only
// provides the server; the shared database is not touched.
const CUID = /^c[a-z0-9]{24}$/;
const migrationsDir = new URL("../prisma/migrations/", import.meta.url);
const name = `hsulab_migtest_${randomBytes(4).toString("hex")}`;
const server = new URL(process.env.DATABASE_URL);
const admin = new pg.Client({ connectionString: server.href });
let db;

const migrations = (await readdir(migrationsDir, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const sql = (migration) => readFile(new URL(`${migration}/migration.sql`, migrationsDir), "utf8");
const idRewrite = "202611280004_cuid_ids";
const slugs = "202611280005_public_slugs";

before(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(server.href);
  url.pathname = `/${name}`;
  db = new pg.Client({ connectionString: url.href });
  await db.connect();
  for (const migration of migrations.slice(0, migrations.indexOf(idRewrite)))
    await db.query(await sql(migration));
});

after(async () => {
  await db?.end();
  await admin.query(`DROP DATABASE IF EXISTS ${name}`);
  await admin.end();
});

const uuidMember = "89170097-80a0-4cfa-bc5b-91014790e714";
const cuidMember = "cmurojwo200001ymokas9a8gp";
const booking = "2e448dc7-83b3-4e9c-923d-645b27020935";

test("both migrations carry the marker that selects the stopped-writer flow", async () => {
  // portal deploy/k8s/migration-plan.mjs classify() honours this marker first.
  for (const migration of [idRewrite, slugs])
    assert.match(await sql(migration), /^--\s*hsulab:requires-downtime\b/);
});

test("non-CUID ids are rewritten everywhere and slugs are backfilled", async () => {
  await db.query(`
    INSERT INTO "Member" (id, "displayName", "displayNameEn", "updatedAt", "createdAt") VALUES
      ('${cuidMember}', '徐禕佑', 'Yi-Yu Alan Hsu', now(), '2026-01-01'),
      ('${uuidMember}', '陳柏安', 'Bo-An Chen', now(), '2026-01-02'),
      ('localfixture-chen', '陳小安', 'Bo-An Chén', now(), '2026-01-03'),
      ('cmwxe4w6j0001082k7lgljfru', '林世璿', NULL, now(), '2026-01-04');
    INSERT INTO "Publication" (id, title, type, year, venue, "updatedAt", "createdAt") VALUES
      ('clef2026-paper326', 'Frozen-Detector Cluster-Level Late Fusion for Positive-Unlabeled Marine Object Detection', 'CONFERENCE_PAPER', 2026, 'CLEF 2026', now(), '2026-01-01'),
      ('hsu-alan-a03', '應用顯示科技與人工智慧於籃球教學場域', 'RESEARCH', 2025, 'X', now(), '2026-01-02'),
      ('hsu-alan-c06', 'Using deep learning to identify translational research in genomic medicine beyond bench to bedside', 'CONFERENCE_PAPER', 2019, 'Y', now(), '2026-01-03'),
      ('hsu-alan-j03', 'Using deep learning to identify translational research in genomic medicine beyond bench to bedside', 'JOURNAL_ARTICLE', 2019, 'Z', now(), '2026-01-04');
    INSERT INTO "PublicationAuthor" (id, "publicationId", position, "memberId") VALUES
      ('clef2026-p326-a1', 'clef2026-paper326', 1, '${uuidMember}'),
      ('clef2026-p326-a2', 'clef2026-paper326', 2, '${cuidMember}');
    INSERT INTO "Booking" (id, "requestKey", "requesterId", purpose, "startsAt", "endsAt", "timeZone", "expiresAt", "icsUid", "updatedAt")
      VALUES ('${booking}', 'f1c4a5b6-0000-4000-8000-000000000001', '${cuidMember}', 'Meet',
        now() + interval '2 days', now() + interval '50 hours', 'Asia/Taipei', now() + interval '1 day', 'ics-1', now());
    INSERT INTO "BookingParticipant" (id, "bookingId", "memberId", "invitedById", "expiresAt")
      VALUES ('cmwxez5k9000m082k7gjk5vp1', '${booking}', '${uuidMember}', '${cuidMember}', now());
    INSERT INTO "Notification" (id, "recipientId", topic, category, "subjectType", "subjectId", "actorId", data, url, "dedupeKey") VALUES
      ('976228eb-c483-4840-9efa-ad42946f05ea', '${uuidMember}', 'publication.edited', 'collaboration', 'publication', 'clef2026-paper326', '${uuidMember}',
        '{"kind": "publication", "id": "clef2026-paper326"}', '/workspace/publications?edit=clef2026-paper326',
        'publication:clef2026-paper326:edited:${uuidMember}'),
      ('cmwxeydep000k082kvxg8p0fc', '${cuidMember}', 'booking.requested', 'booking', 'booking', '${booking}', NULL,
        '{}', '/workspace/calendar?booking=${booking}', 'booking:${booking}:requested:${cuidMember}');
    INSERT INTO "NotificationDelivery" (id, "notificationId", channel)
      VALUES ('976228eb-c483-4840-9efa-ad42946f05ea:email', '976228eb-c483-4840-9efa-ad42946f05ea', 'EMAIL');
    INSERT INTO "ContentAudit" (id, kind, "contentId", action, "actorIssuer", "actorSubject", "actorMemberId", version) VALUES
      ('clef2026-p326-import', 'publication', 'clef2026-paper326', 'operator-import', 'urn:x', 'y', 'operator', 1),
      ('cmwx0000000000000000audit', 'member', '${uuidMember}', 'update', 'urn:x', 'y', '${uuidMember}', 2),
      ('cmwx0000000000000000dirxx', 'member', 'directory', 'update', 'urn:x', 'y', '${cuidMember}', 3);
  `);

  await db.query(await sql(idRewrite));

  for (const table of [
    "Member",
    "Publication",
    "PublicationAuthor",
    "Booking",
    "BookingParticipant",
    "Notification",
    "NotificationDelivery",
    "ContentAudit",
  ]) {
    const { rows } = await db.query(`SELECT id FROM "${table}"`);
    for (const row of rows) assert.match(row.id, CUID, `${table} ${row.id}`);
  }
  const chen = (await db.query(`SELECT id FROM "Member" WHERE "displayName" = '陳柏安'`)).rows[0]
    .id;
  const paper = (await db.query(`SELECT id FROM "Publication" WHERE venue = 'CLEF 2026'`)).rows[0]
    .id;
  const newBooking = (await db.query(`SELECT id FROM "Booking"`)).rows[0].id;
  // A CUID-shaped id stays as it was.
  assert.equal(
    (await db.query(`SELECT count(*)::int AS n FROM "Member" WHERE id = '${cuidMember}'`)).rows[0]
      .n,
    1,
  );
  // Foreign keys followed.
  const authors = await db.query(
    `SELECT "memberId" FROM "PublicationAuthor" WHERE "publicationId" = $1 ORDER BY position`,
    [paper],
  );
  assert.deepEqual(
    authors.rows.map((row) => row.memberId),
    [chen, cuidMember],
  );
  const participant = (await db.query(`SELECT * FROM "BookingParticipant"`)).rows[0];
  assert.equal(participant.bookingId, newBooking);
  assert.equal(participant.memberId, chen);
  // Ids inside text, JSON and links, whole tokens only.
  const publicationNote = (
    await db.query(`SELECT * FROM "Notification" WHERE "subjectType" = 'publication'`)
  ).rows[0];
  assert.equal(publicationNote.recipientId, chen);
  assert.equal(publicationNote.subjectId, paper);
  assert.equal(publicationNote.actorId, chen);
  assert.equal(publicationNote.url, `/workspace/publications?edit=${paper}`);
  assert.equal(publicationNote.dedupeKey, `publication:${paper}:edited:${chen}`);
  assert.deepEqual(publicationNote.data, { kind: "publication", id: paper });
  const delivery = (await db.query(`SELECT * FROM "NotificationDelivery"`)).rows[0];
  assert.equal(delivery.notificationId, publicationNote.id);
  const bookingNote = (
    await db.query(`SELECT * FROM "Notification" WHERE "subjectType" = 'booking'`)
  ).rows[0];
  assert.equal(bookingNote.id, "cmwxeydep000k082kvxg8p0fc");
  assert.equal(bookingNote.url, `/workspace/calendar?booking=${newBooking}`);
  const audits = (await db.query(`SELECT * FROM "ContentAudit" ORDER BY version`)).rows;
  assert.deepEqual(
    audits.map((row) => [row.contentId, row.actorMemberId]),
    [
      [paper, "operator"],
      [chen, chen],
      ["directory", cuidMember],
    ],
  );

  // Idempotent: nothing left to change.
  const snapshot = (await db.query(`SELECT id FROM "Member" ORDER BY id`)).rows;
  await db.query(await sql(idRewrite));
  assert.deepEqual((await db.query(`SELECT id FROM "Member" ORDER BY id`)).rows, snapshot);

  await db.query(await sql(slugs));
  const memberSlugs = (
    await db.query(`SELECT "displayName", slug FROM "Member" ORDER BY "createdAt"`)
  ).rows;
  const lin = (await db.query(`SELECT id FROM "Member" WHERE "displayName" = '林世璿'`)).rows[0].id;
  assert.deepEqual(
    memberSlugs.map((row) => row.slug),
    ["yi-yu-alan-hsu", "bo-an-chen", "bo-an-ch-n", `member-${lin.slice(-8)}`],
  );
  const pubSlugs = (await db.query(`SELECT id, slug FROM "Publication" ORDER BY "createdAt"`)).rows;
  assert.deepEqual(
    pubSlugs.map((row) => row.slug),
    [
      "2026-frozen-detector-cluster-level-late-fusion",
      `2025-${pubSlugs[1].id.slice(-8)}`,
      "2019-deep-learning-identify-translational-research-genomic",
      "2019-deep-learning-identify-translational-research-genomic-2",
    ],
  );
});

test("a member with a stored photo stops the id rewrite", async () => {
  await db.query(
    `INSERT INTO "Member" (id, slug, "displayName", "avatarUpdatedAt", "updatedAt") VALUES ('legacy-photo-1', 'legacy-photo', 'X', now(), now())`,
  );
  await assert.rejects(db.query(await sql(idRewrite)), /stored photo/);
  await db.query(`DELETE FROM "Member" WHERE id = 'legacy-photo-1'`);
});
