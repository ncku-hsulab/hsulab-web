import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import {
  applyMemberChange,
  applyOwnProfileChange,
  listAdminMembers,
  MemberError,
  readAdminMember,
  readOwnProfile,
} from "../src/member-admin.functions.ts";
import { readPublicMember } from "../src/public-content.functions.ts";
import { websiteDb } from "../src/db.server.ts";

// Run with: node --import tsx --test test/member-admin.integration.mjs
const db = websiteDb();
const adminId = randomUUID();
const createdIds = [];
const publicationIds = [];
const blogIds = [];
const actor = {
  state: "authenticated",
  issuer: "https://member-test.invalid",
  subject: randomUUID(),
  roles: ["admin"],
  member: { id: adminId, displayName: "Member test admin", title: null },
};

after(async () => {
  try {
    await db.contentAudit.deleteMany({
      where: {
        OR: [
          { kind: "member", contentId: { in: [...createdIds, adminId] } },
          { kind: "blog", contentId: { in: blogIds } },
        ],
      },
    });
    await db.blogPost.deleteMany({ where: { id: { in: blogIds } } });
    await db.publication.deleteMany({ where: { id: { in: publicationIds } } });
    await db.member.deleteMany({ where: { id: { in: createdIds } } });
    await db.member.deleteMany({ where: { id: adminId } });
  } finally {
    await db.$disconnect();
  }
});

const rejected = (code) => (error) => error instanceof MemberError && error.code === code;

test("admin maintains unlinked members without changing identity binding", async () => {
  await db.member.create({
    data: {
      id: adminId,
      displayName: "Member test admin",
      centralIssuer: actor.issuer,
      centralSubject: actor.subject,
    },
  });
  const input = {
    action: "create",
    displayName: "Research member",
    title: "博士生",
    bio: "Computer vision",
    isListed: false,
  };
  await assert.rejects(applyMemberChange(null, input), rejected("FORBIDDEN"));
  await assert.rejects(listAdminMembers({ ...actor, roles: ["member"] }), rejected("FORBIDDEN"));
  await assert.rejects(listAdminMembers({ state: "unavailable" }), rejected("UNAVAILABLE"));
  await assert.rejects(
    applyMemberChange(actor, { ...input, centralSubject: actor.subject }),
    rejected("INVALID"),
  );
  const created = await applyMemberChange(actor, input);
  createdIds.push(created.id);
  const initial = await readAdminMember(actor, { id: created.id });
  assert.equal(initial.version, 1);
  assert.equal(initial.accountLinked, false);
  assert.equal(initial.isListed, false);
  assert.equal((await readAdminMember(actor, { id: adminId })).accountLinked, true);

  const updated = await applyMemberChange(actor, {
    ...input,
    action: "update",
    id: created.id,
    version: 1,
    isListed: true,
  });
  assert.equal(updated.version, 2);
  assert.equal(
    (await db.member.findUniqueOrThrow({ where: { id: created.id } })).centralSubject,
    null,
  );
  assert.equal(
    (await listAdminMembers(actor, { query: "Research member", visibility: "listed" })).items[0].id,
    created.id,
  );
  assert.equal(
    (await listAdminMembers(actor, { query: "Research member", visibility: "hidden" })).items
      .length,
    0,
  );
  await assert.rejects(
    applyMemberChange(actor, { ...input, action: "update", id: created.id, version: 1 }),
    rejected("CONFLICT"),
  );
  const history = await db.contentAudit.findMany({
    where: { kind: "member", contentId: created.id },
    orderBy: { version: "asc" },
  });
  assert.deepEqual(
    history.map((event) => [event.action, event.version]),
    [
      ["create", 1],
      ["update", 2],
    ],
  );
});

test("public member details exclude hidden members and draft publications", async () => {
  const memberId = createdIds[0];
  assert.ok(memberId);
  assert.equal(await readPublicMember(adminId), null);
  const publishedId = randomUUID();
  const draftId = randomUUID();
  publicationIds.push(publishedId, draftId);
  for (const [id, status] of [
    [publishedId, "PUBLISHED"],
    [draftId, "DRAFT"],
  ]) {
    await db.publication.create({
      data: {
        id,
        title: `Member publication ${status}`,
        venue: "Test Venue",
        year: 2025,
        type: "JOURNAL_ARTICLE",
        status,
        authors: { create: { position: 1, memberId } },
      },
    });
  }
  const visible = await readPublicMember(memberId);
  assert.equal(visible?.displayName, "Research member");
  assert.deepEqual(
    visible?.publications.map((item) => item.id),
    [publishedId],
  );
  await db.member.update({ where: { id: memberId }, data: { isListed: false } });
  assert.equal(await readPublicMember(memberId), null);
});

test("member list applies its search filter on later pages", async () => {
  const prefix = `member-page-${randomUUID()}`;
  const rows = Array.from({ length: 28 }, (_, index) => ({
    id: randomUUID(),
    displayName: `${prefix}-${index}`,
    isListed: true,
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  }));
  createdIds.push(...rows.map((row) => row.id));
  await db.member.createMany({ data: rows });
  const first = await listAdminMembers(actor, { query: prefix, visibility: "listed" });
  assert.equal(first.items.length, 25);
  assert.ok(first.nextCursor);
  const second = await listAdminMembers(actor, {
    query: prefix,
    visibility: "listed",
    cursor: first.nextCursor,
  });
  assert.equal(second.items.length, 3);
  assert.equal(new Set([...first.items, ...second.items].map((row) => row.id)).size, 28);
});

test("linked members can edit their own profile but not visibility or identity", async () => {
  const own = { ...actor, roles: ["member"] };
  assert.equal((await readOwnProfile(own)).id, adminId);
  await assert.rejects(readOwnProfile(null), rejected("FORBIDDEN"));
  await assert.rejects(readOwnProfile({ state: "unavailable" }), rejected("UNAVAILABLE"));
  await assert.rejects(
    applyOwnProfileChange(own, {
      version: 1,
      displayName: "Self edited",
      title: "研究員",
      bio: "Own profile",
      isListed: true,
    }),
    rejected("INVALID"),
  );
  const updated = await applyOwnProfileChange(own, {
    version: 1,
    displayName: "Self edited",
    title: "研究員",
    bio: "Own profile",
  });
  assert.equal(updated.version, 2);
  const member = await db.member.findUniqueOrThrow({ where: { id: adminId } });
  assert.equal(member.displayName, "Self edited");
  assert.equal(member.isListed, false);
  assert.equal(member.centralSubject, actor.subject);
  await assert.rejects(
    applyOwnProfileChange(own, { version: 1, displayName: "Stale", title: null, bio: null }),
    rejected("CONFLICT"),
  );
  assert.equal(
    (await db.contentAudit.findFirst({ where: { kind: "member", contentId: adminId } })).action,
    "self-update",
  );
});

test("rich profiles persist safely and aggregate only public authored work", async () => {
  const own = { ...actor, roles: ["member"] };
  const before = await readOwnProfile(own);
  const input = {
    version: before.version,
    displayName: before.displayName,
    title: before.title,
    bio: before.bio,
    bioHtml: '<h2>Research</h2><p onclick="alert(1)">Safe profile</p>',
    publicEmail: "public@example.org",
    secondaryEmail: "other@example.org",
    websiteUrl: "https://example.org/research",
    researchInterests: "Vision",
    office: "Room 101",
  };
  await applyOwnProfileChange(own, input);
  const saved = await readOwnProfile(own);
  assert.equal(saved.bio, "Research Safe profile");
  assert.equal(saved.bioHtml, "<h2>Research</h2><p>Safe profile</p>");
  assert.equal(saved.publicEmail, "public@example.org");
  assert.equal(saved.secondaryEmail, "other@example.org");
  await assert.rejects(
    applyOwnProfileChange(own, {
      ...input,
      version: saved.version,
      websiteUrl: "javascript:alert(1)",
    }),
    rejected("INVALID"),
  );
  assert.equal((await readOwnProfile(own)).version, saved.version);
  await applyOwnProfileChange(own, {
    version: saved.version,
    displayName: saved.displayName,
    title: saved.title,
    bio: saved.bio,
  });
  assert.equal((await readOwnProfile(own)).bioHtml, saved.bioHtml);
  assert.equal((await readOwnProfile(own)).publicEmail, saved.publicEmail);

  const visible = randomUUID();
  const draft = randomUUID();
  const other = randomUUID();
  blogIds.push(visible, draft, other);
  for (const id of blogIds) {
    await db.blogPost.create({
      data: {
        id,
        slug: `member-test-${id}`,
        title: `Article ${id}`,
        body: "Test",
        status: id === draft ? "DRAFT" : "PUBLISHED",
      },
    });
    await db.contentAudit.create({
      data: {
        kind: "blog",
        contentId: id,
        action: "create",
        actorIssuer: actor.issuer,
        actorSubject: actor.subject,
        actorMemberId: id === other ? createdIds[0] : adminId,
        version: 1,
      },
    });
  }
  // Editing someone else's article must not claim authorship.
  await db.contentAudit.create({
    data: {
      kind: "blog",
      contentId: other,
      action: "update",
      actorIssuer: actor.issuer,
      actorSubject: actor.subject,
      actorMemberId: adminId,
      version: 2,
    },
  });
  assert.deepEqual(
    (await readOwnProfile(own)).posts.map((post) => post.id),
    [visible],
  );
  assert.deepEqual(
    (await readAdminMember(actor, { id: createdIds[0] })).publications.map((work) => work.id),
    [publicationIds[0]],
  );
});
