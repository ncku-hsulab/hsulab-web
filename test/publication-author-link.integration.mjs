import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import {
  PublicationError,
  readAdminPublication,
} from "../src/features/publications/server/publication-admin.functions.ts";
import {
  authorClaimOptions,
  changeAuthorClaim,
  linkPublicationAuthor,
} from "../src/features/publications/server/publication-author-link.functions.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run with: node --env-file=.env.local --import tsx --test test/publication-author-link.integration.mjs
const db = websiteDb();
const issuer = "https://author-link-test.invalid";
const editorId = randomUUID();
const selfId = randomUUID();
const seniorId = randomUUID();
const thirdId = randomUUID();
const publicationId = randomUUID();
const identity = (memberId, roles) => ({
  state: "authenticated",
  issuer,
  subject: memberId,
  roles,
  member: { id: memberId, displayName: memberId, title: null },
});
const editor = identity(editorId, ["editor"]);
const self = identity(selfId, ["member"]);
const senior = identity(seniorId, ["member"]);
const third = identity(thirdId, ["member"]);
const rejected = (code) => (error) => error instanceof PublicationError && error.code === code;
const claimRefused = rejected("INVALID");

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
const claimsAt = (position) =>
  db.publicationAuthorClaim.count({ where: { publicationId, position } });

after(async () => {
  try {
    await db.contentAudit.deleteMany({ where: { kind: "publication", contentId: publicationId } });
    await db.publication.deleteMany({ where: { id: publicationId } });
    await db.member.deleteMany({
      where: { id: { in: [editorId, selfId, seniorId, thirdId] } },
    });
  } finally {
    await db.$disconnect();
  }
});

test("a published byline accepts author links from editors; members claim and approvers decide", async () => {
  await db.member.createMany({
    data: [
      {
        id: editorId,
        displayName: "Link editor",
        centralIssuer: issuer,
        centralSubject: editorId,
        notifyLevel: "editor",
        notifyLevelObservedAt: new Date(),
      },
      { id: selfId, displayName: "Link self" },
      { id: seniorId, displayName: "Link senior" },
      { id: thirdId, displayName: "Link third" },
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

  // An editor links anyone directly; stale versions are refused.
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

  // A member's "this one is me" is a pending claim. Nothing is linked, no edit right is
  // granted, and every refusal answers the same INVALID (no output, entry or version leaks).
  const request = (actor, position, version = 2, id = publicationId) =>
    linkPublicationAuthor(actor, {
      action: "link",
      id,
      version,
      position,
      memberId: actor.member.id,
    });
  await assert.rejects(request(self, 2, 1), claimRefused, "stale version");
  await assert.rejects(request(self, 1), claimRefused, "entry already linked");
  await assert.rejects(request(self, 9), claimRefused, "no such entry");
  await assert.rejects(request(self, 2, 2, randomUUID()), claimRefused, "no such output");
  assert.deepEqual(await request(self, 2), { id: publicationId, version: 2 });
  await assert.rejects(request(self, 2), claimRefused, "one pending claim per member");
  assert.equal(await claimsAt(2), 1);
  assert.deepEqual(await byline(), [
    [1, seniorId, null],
    [2, null, "Me Myself"],
    [3, null, "Outside Coauthor"],
  ]);
  assert.equal((await state()).version, 2, "a claim does not change the output");
  assert.equal(await readAdminPublication(self, { id: publicationId }), null, "no edit access");
  await assert.rejects(
    linkPublicationAuthor(self, { action: "unlink", id: publicationId, version: 2, position: 1 }),
    rejected("FORBIDDEN"),
  );
  // Approvers (editors and linked authors) are told; the claimant is not.
  const notified = await db.notification.findMany({
    where: { topic: "collaboration.author_claim", subjectId: publicationId },
    select: { recipientId: true },
  });
  const recipients = new Set(notified.map((row) => row.recipientId));
  assert.ok(recipients.has(seniorId), "a linked author hears about it");
  assert.ok(recipients.has(editorId), "editors hear about it");
  assert.ok(!recipients.has(selfId), "the claimant does not");

  // Another member claims the same entry; an editor declines it. The claimant cancels their own.
  assert.deepEqual(await request(third, 2), { id: publicationId, version: 2 });
  assert.equal(await claimsAt(2), 2);
  assert.deepEqual(
    await changeAuthorClaim(editor, {
      action: "decline",
      id: publicationId,
      position: 2,
      memberId: thirdId,
    }),
    { id: publicationId, version: 2 },
  );
  assert.equal(await claimsAt(2), 1);
  await assert.rejects(
    changeAuthorClaim(third, { action: "cancel", id: publicationId, position: 2 }),
    claimRefused,
    "a member cannot cancel a claim they did not make",
  );
  assert.deepEqual(
    await changeAuthorClaim(self, { action: "cancel", id: publicationId, position: 2 }),
    {
      id: publicationId,
      version: 2,
    },
  );
  await assert.rejects(
    changeAuthorClaim(self, { action: "cancel", id: publicationId, position: 2 }),
    claimRefused,
    "already cancelled",
  );
  assert.equal(await claimsAt(2), 0);

  // Approval: a linked author or editor decides; the claimant cannot, and a stale version or
  // a changed entry is refused.
  assert.deepEqual(await request(self, 2), { id: publicationId, version: 2 });
  const approve = (actor, version = 2, memberId = selfId) =>
    changeAuthorClaim(actor, {
      action: "approve",
      id: publicationId,
      version,
      position: 2,
      memberId,
    });
  await assert.rejects(approve(self), claimRefused, "the claimant cannot approve their own claim");
  await assert.rejects(approve(third), claimRefused, "a stranger cannot approve");
  await assert.rejects(approve(senior, 1), claimRefused, "a stale version is refused");
  assert.deepEqual(await approve(senior), { id: publicationId, version: 3 });
  assert.equal(await claimsAt(2), 0, "approval clears the entry's claims");
  await assert.rejects(approve(senior, 3), claimRefused, "an entry is approved once");

  // A declined claim cannot be approved afterwards.
  assert.deepEqual(await request(third, 3, 3), { id: publicationId, version: 3 });
  assert.deepEqual(
    await changeAuthorClaim(editor, {
      action: "decline",
      id: publicationId,
      position: 3,
      memberId: thirdId,
    }),
    { id: publicationId, version: 3 },
  );
  await assert.rejects(
    changeAuthorClaim(senior, {
      action: "approve",
      id: publicationId,
      version: 3,
      position: 3,
      memberId: thirdId,
    }),
    claimRefused,
    "declined claims are gone",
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
    select: { action: true, version: true, actorMemberId: true },
  });
  const actual = audit.map((row) => `${row.action}@${row.version}:${row.actorMemberId}`).sort();
  const expected = [
    `link-author@2:${editorId}`,
    `claim-author@2:${selfId}`,
    `claim-author@2:${thirdId}`,
    `decline-claim@2:${editorId}`,
    `cancel-claim@2:${selfId}`,
    `claim-author@2:${selfId}`,
    `approve-claim@3:${seniorId}`,
    `claim-author@3:${thirdId}`,
    `decline-claim@3:${editorId}`,
    `unlink-author@4:${editorId}`,
  ].sort();
  assert.deepEqual(actual, expected);
});

test("claim options list only unlinked entries a signed-in non-author has not asked about", async () => {
  const outsider = identity(thirdId, ["member"]);
  const options = await authorClaimOptions(outsider, publicationId);
  assert.equal(options.state, "ready");
  assert.equal(options.version, 4);
  // Position 2 is the linked member's own entry; only unlinked entries are claimable.
  assert.ok(!options.claimable.includes(2));
  assert.ok(options.claimable.every((position) => [1, 3].includes(position)));
  // Once the outsider has asked, that entry moves from claimable to requested.
  const asked = options.claimable.find((position) => position === 3);
  if (asked !== undefined) {
    await changeAuthorClaim(outsider, {
      action: "request",
      id: publicationId,
      version: 4,
      position: 3,
    });
    const after = await authorClaimOptions(outsider, publicationId);
    assert.ok(!after.claimable.includes(3));
    assert.ok(after.requested.includes(3));
    await changeAuthorClaim(outsider, { action: "cancel", id: publicationId, position: 3 });
  }
  // Someone on the byline sees no claims; anonymous visitors see nothing either.
  assert.deepEqual(
    (await authorClaimOptions(identity(selfId, ["member"]), publicationId)).claimable,
    [],
  );
  assert.deepEqual(await authorClaimOptions(null, publicationId), { state: "signed-out" });
  assert.deepEqual(await authorClaimOptions(outsider, `${publicationId}-missing`), {
    state: "not-found",
  });
});
