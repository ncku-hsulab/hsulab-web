import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PublicationError } from "../src/features/publications/server/publication-admin.functions.ts";
import { linkPublicationAuthor } from "../src/features/publications/server/publication-author-link.functions.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run with: node --env-file=.env.local --import tsx --test test/publication-author-link.integration.mjs
const db = websiteDb();
const editorId = randomUUID();
const selfId = randomUUID();
const seniorId = randomUUID();
const publicationId = randomUUID();
const identity = (memberId, roles) => ({
  state: "authenticated",
  issuer: "https://author-link-test.invalid",
  subject: memberId,
  roles,
  member: { id: memberId, displayName: memberId, title: null },
});
const editor = identity(editorId, ["editor"]);
const self = identity(selfId, ["member"]);
const rejected = (code) => (error) => error instanceof PublicationError && error.code === code;

const byline = async () =>
  (
    await db.publicationAuthor.findMany({
      where: { publicationId },
      orderBy: { position: "asc" },
      select: { position: true, memberId: true, externalName: true },
    })
  ).map((row) => [row.position, row.memberId, row.externalName]);
const state = () =>
  db.publication.findUniqueOrThrow({
    where: { id: publicationId },
    select: { version: true, status: true, title: true, venue: true, year: true },
  });

after(async () => {
  try {
    await db.contentAudit.deleteMany({ where: { kind: "publication", contentId: publicationId } });
    await db.publication.deleteMany({ where: { id: publicationId } });
    await db.member.deleteMany({ where: { id: { in: [editorId, selfId, seniorId] } } });
  } finally {
    await db.$disconnect();
  }
});

test("a published byline accepts author links only, with versions and audit", async () => {
  await db.member.createMany({
    data: [
      { id: editorId, displayName: "Link editor" },
      { id: selfId, displayName: "Link self" },
      { id: seniorId, displayName: "Link senior" },
    ],
  });
  await db.publication.create({
    data: {
      id: publicationId,
      title: "Published byline",
      venue: "Link venue",
      year: 2024,
      type: "JOURNAL_ARTICLE",
      status: "PUBLISHED",
      publishedAt: new Date(),
      authors: {
        create: [
          { position: 1, externalName: "Senior Wang" },
          { position: 2, externalName: "Me Myself" },
          { position: 3, externalName: "Outside Coauthor" },
        ],
      },
    },
  });

  // Refused: anonymous, a member linking someone else, malformed or extra fields.
  await assert.rejects(
    linkPublicationAuthor(null, {
      action: "link",
      id: publicationId,
      version: 1,
      position: 1,
      memberId: seniorId,
    }),
    rejected("SIGNED_OUT"),
  );
  await assert.rejects(
    linkPublicationAuthor(self, {
      action: "link",
      id: publicationId,
      version: 1,
      position: 1,
      memberId: seniorId,
    }),
    rejected("FORBIDDEN"),
  );
  for (const extra of [
    { externalName: "Renamed" },
    { authors: [] },
    { position: 0 },
    { title: "x" },
  ])
    await assert.rejects(
      linkPublicationAuthor(editor, {
        action: "link",
        id: publicationId,
        version: 1,
        position: 1,
        memberId: seniorId,
        ...extra,
      }),
      rejected("INVALID"),
    );
  await assert.rejects(
    linkPublicationAuthor(editor, {
      action: "link",
      id: publicationId,
      version: 1,
      position: 9,
      memberId: seniorId,
    }),
    rejected("INVALID"),
  );
  await assert.rejects(
    linkPublicationAuthor(editor, {
      action: "link",
      id: publicationId,
      version: 1,
      position: 1,
      memberId: randomUUID(),
    }),
    rejected("INVALID"),
  );
  assert.equal((await state()).version, 1);

  // An editor links anyone; stale versions are refused.
  assert.deepEqual(
    await linkPublicationAuthor(editor, {
      action: "link",
      id: publicationId,
      version: 1,
      position: 1,
      memberId: seniorId,
    }),
    { id: publicationId, version: 2 },
  );
  await assert.rejects(
    linkPublicationAuthor(editor, {
      action: "link",
      id: publicationId,
      version: 1,
      position: 3,
      memberId: editorId,
    }),
    rejected("CONFLICT"),
  );
  // The same person twice, or an entry that is already linked, is refused.
  await assert.rejects(
    linkPublicationAuthor(editor, {
      action: "link",
      id: publicationId,
      version: 2,
      position: 3,
      memberId: seniorId,
    }),
    rejected("INVALID"),
  );
  await assert.rejects(
    linkPublicationAuthor(editor, {
      action: "link",
      id: publicationId,
      version: 2,
      position: 1,
      memberId: editorId,
    }),
    rejected("CONFLICT"),
  );

  // A member says "this one is me", but cannot unlink anyone, themself included.
  assert.deepEqual(
    await linkPublicationAuthor(self, {
      action: "link",
      id: publicationId,
      version: 2,
      position: 2,
      memberId: selfId,
    }),
    { id: publicationId, version: 3 },
  );
  for (const position of [1, 2])
    await assert.rejects(
      linkPublicationAuthor(self, { action: "unlink", id: publicationId, version: 3, position }),
      rejected("FORBIDDEN"),
    );

  // An editor unlinks; the entry keeps the name it showed.
  assert.deepEqual(
    await linkPublicationAuthor(editor, {
      action: "unlink",
      id: publicationId,
      version: 3,
      position: 1,
    }),
    { id: publicationId, version: 4 },
  );
  await assert.rejects(
    linkPublicationAuthor(editor, { action: "unlink", id: publicationId, version: 4, position: 1 }),
    rejected("CONFLICT"),
  );

  assert.deepEqual(await byline(), [
    [1, null, "Link senior"],
    [2, selfId, null],
    [3, null, "Outside Coauthor"],
  ]);
  assert.deepEqual(await state(), {
    version: 4,
    status: "PUBLISHED",
    title: "Published byline",
    venue: "Link venue",
    year: 2024,
  });
  const audit = await db.contentAudit.findMany({
    where: { kind: "publication", contentId: publicationId },
    orderBy: { version: "asc" },
    select: { action: true, version: true, actorMemberId: true },
  });
  assert.deepEqual(audit, [
    { action: "link-author", version: 2, actorMemberId: editorId },
    { action: "link-author", version: 3, actorMemberId: selfId },
    { action: "unlink-author", version: 4, actorMemberId: editorId },
  ]);
});
