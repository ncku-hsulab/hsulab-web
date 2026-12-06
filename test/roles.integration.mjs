import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import {
  applyContentChange,
  ContentError,
  listAdminContent,
  readAdminContent,
  readDraftDeletion,
} from "../src/features/content/server/content-admin.functions.ts";
import {
  applyTaxonomyChange,
  readPostOptions,
  TaxonomyError,
} from "../src/features/content/server/post-taxonomy.functions.ts";
import {
  applyPublicationChange,
  listAdminPublications,
  PublicationError,
  readAdminPublication,
  readPublicationDeletion,
} from "../src/features/publications/server/publication-admin.functions.ts";
import { listAdminMembers } from "../src/features/members/server/member-admin.functions.ts";
import { MemberError } from "../src/features/members/server/member-guard.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Member, editor and administrator capabilities against a real database.
// Run with: node --env-file=.env.local --import tsx --test test/roles.integration.mjs
const db = websiteDb();
const run = randomUUID().slice(0, 8);
const issuer = "https://roles-test.invalid";
const people = Object.fromEntries(
  ["alice", "bob", "carol", "admin"].map((name) => [name, `roles-${run}-${name}`]),
);
const identity = (name, roles) => ({
  state: "authenticated",
  issuer,
  subject: `${run}-${name}`,
  roles,
  member: { id: people[name], displayName: name, title: null },
});
const alice = identity("alice", ["member"]);
const bob = identity("bob", ["member"]);
const carol = identity("carol", ["editor"]);
const admin = identity("admin", ["admin"]);
const posts = [];
const outputs = [];

const rejected = (type, code) => (error) => error instanceof type && error.code === code;
const blog = (slug, extra = {}) => ({
  action: "create",
  kind: "blog",
  slug: `roles-${run}-${slug}`,
  title: `Roles ${slug}`,
  body: "Body",
  ...extra,
});
const self = (name) => ({ memberId: people[name], externalName: null });

before(async () => {
  for (const [name, id] of Object.entries(people))
    await db.member.create({
      data: { id, displayName: name, centralIssuer: issuer, centralSubject: `${run}-${name}` },
    });
});

after(async () => {
  try {
    await db.contentAudit.deleteMany({ where: { actorIssuer: issuer } });
    await db.post.deleteMany({ where: { id: { in: posts } } });
    await db.post.deleteMany({ where: { slug: { startsWith: `roles-${run}-` } } });
    await db.publication.deleteMany({ where: { id: { in: outputs } } });
    await db.member.deleteMany({ where: { id: { in: Object.values(people) } } });
  } finally {
    await db.$disconnect();
  }
});

test("members write their own blog posts and nothing else", async () => {
  // A new post always names its writer, even when other authors were chosen.
  const own = await applyContentChange(alice, blog("own", { authors: [self("bob")] }));
  posts.push(own.id);
  const authors = await db.postAuthor.findMany({
    where: { postId: own.id },
    orderBy: { position: "asc" },
  });
  assert.deepEqual(
    authors.map((row) => row.memberId),
    [people.bob, people.alice],
  );
  const solo = await applyContentChange(alice, blog("solo"));
  posts.push(solo.id);
  const others = await applyContentChange(carol, blog("others"));
  posts.push(others.id);

  // Bob is a co-author of Alice's post and may edit it; Bob has no claim on Carol's post.
  const update = (id, version, extra = {}) => ({
    action: "update",
    kind: "blog",
    id,
    version,
    slug: `roles-${run}-own`,
    title: "Edited",
    body: "Edited",
    ...extra,
  });
  const edited = await applyContentChange(bob, update(own.id, 1));
  assert.equal(edited.version, 2);
  await assert.rejects(
    applyContentChange(alice, { ...update(others.id, 1), slug: `roles-${run}-others` }),
    rejected(ContentError, "FORBIDDEN"),
  );
  // Submitting oneself as an author does not grant access: the stored authors decide.
  await assert.rejects(
    applyContentChange(alice, {
      ...update(others.id, 1),
      slug: `roles-${run}-others`,
      authors: [self("alice")],
    }),
    rejected(ContentError, "FORBIDDEN"),
  );
  await assert.rejects(
    applyContentChange(alice, update(own.id, 2, { authors: [self("bob")] })),
    rejected(ContentError, "AUTHOR_REQUIRED"),
  );
  for (const action of ["publish", "translate"])
    await assert.rejects(
      applyContentChange(alice, { action, kind: "blog", id: others.id, version: 1 }),
      rejected(ContentError, "FORBIDDEN"),
    );
  await assert.rejects(
    readDraftDeletion(alice, { kind: "blog", id: others.id }),
    rejected(ContentError, "FORBIDDEN"),
  );
  assert.equal(await readAdminContent(alice, { kind: "blog", id: others.id }), null);
  assert.equal((await readAdminContent(bob, { kind: "blog", id: own.id }))?.title, "Edited");

  // Publish, unpublish and delete directly, without review.
  const published = await applyContentChange(alice, {
    action: "publish",
    kind: "blog",
    id: own.id,
    version: 2,
  });
  const draft = await applyContentChange(alice, {
    action: "unpublish",
    kind: "blog",
    id: own.id,
    version: published.version,
  });
  const impact = await readDraftDeletion(alice, { kind: "blog", id: solo.id });
  await applyContentChange(alice, {
    action: "delete",
    kind: "blog",
    id: solo.id,
    version: impact.version,
    impactKey: impact.impactKey,
  });
  assert.equal(await db.post.count({ where: { id: solo.id } }), 0);
  assert.equal(draft.version, published.version + 1);

  // A list row takes every language: a translation someone else wrote stops a member's
  // article delete, as it would in that translation's own editor.
  const mixed = await applyContentChange(alice, blog("mixed"));
  posts.push(mixed.id);
  const foreign = await db.post.create({
    data: {
      kind: "BLOG",
      locale: "EN",
      slug: `roles-${run}-mixed`,
      title: "Carol's English",
      body: "Local fixture",
      authors: { create: { position: 1, memberId: people.carol } },
    },
  });
  posts.push(foreign.id);
  await assert.rejects(
    readDraftDeletion(alice, { kind: "blog", id: mixed.id, scope: "article" }),
    rejected(ContentError, "FORBIDDEN"),
  );
  const mine = await readDraftDeletion(alice, { kind: "blog", id: mixed.id });
  await assert.rejects(
    applyContentChange(alice, {
      action: "delete",
      kind: "blog",
      id: mixed.id,
      version: mine.version,
      impactKey: mine.impactKey,
      scope: "article",
    }),
    rejected(ContentError, "FORBIDDEN"),
  );
  // Out of the way of the list checks below.
  await db.post.deleteMany({ where: { id: { in: [mixed.id, foreign.id] } } });

  // News, pages and taxonomy stay with editors.
  for (const kind of ["news", "page"]) {
    await assert.rejects(
      applyContentChange(alice, { ...blog(`${kind}-x`), kind }),
      rejected(ContentError, "FORBIDDEN"),
    );
    await assert.rejects(listAdminContent(alice, { kind }), rejected(ContentError, "FORBIDDEN"));
  }
  await assert.rejects(
    applyTaxonomyChange(alice, {
      action: "create-category",
      slug: `roles-${run}-cat`,
      nameZh: "分類",
      nameEn: null,
      position: 0,
    }),
    rejected(TaxonomyError, "FORBIDDEN"),
  );
  assert.ok(Array.isArray((await readPostOptions(alice)).categories));
});

test("lists: members see only their own; editors see all and may narrow to theirs", async () => {
  const query = `roles-${run}-`;
  const slugs = async (who, input = {}) =>
    (await listAdminContent(who, { kind: "blog", query, ...input })).items.map((row) => row.slug);
  assert.deepEqual((await slugs(alice)).sort(), [`roles-${run}-own`]);
  assert.deepEqual(await slugs(alice, { mine: false }), [`roles-${run}-own`]);
  assert.deepEqual((await slugs(carol)).sort(), [`roles-${run}-others`, `roles-${run}-own`]);
  assert.deepEqual(await slugs(carol, { mine: true }), [`roles-${run}-others`]);
  // "All kinds" for a member is their blog posts only.
  const all = await listAdminContent(alice, { kind: "all", query });
  assert.ok(all.items.every((row) => row.kind === "blog"));
  assert.equal(all.viewer.level, "member");
});

test("research outputs follow the same authorship rule; the public selection is editorial", async () => {
  const paper = {
    action: "create",
    title: `Roles ${run} paper`,
    venue: "Venue",
    year: 2026,
    type: "JOURNAL_ARTICLE",
    doi: null,
    authors: [{ memberId: null, externalName: "External" }],
  };
  const own = await applyPublicationChange(alice, paper);
  outputs.push(own.id);
  const stored = await db.publicationAuthor.findMany({
    where: { publicationId: own.id },
    orderBy: { position: "asc" },
  });
  assert.deepEqual(
    stored.map((row) => row.memberId),
    [null, people.alice],
  );
  const theirs = await applyPublicationChange(carol, {
    ...paper,
    title: `Roles ${run} other`,
    type: "RESEARCH",
    authors: [self("carol")],
  });
  outputs.push(theirs.id);

  const update = (id, authors) => ({
    ...paper,
    action: "update",
    id,
    version: 1,
    authors,
  });
  await assert.rejects(
    applyPublicationChange(alice, update(own.id, [{ memberId: null, externalName: "Only" }])),
    rejected(PublicationError, "AUTHOR_REQUIRED"),
  );
  await assert.rejects(
    applyPublicationChange(alice, { ...update(theirs.id, [self("alice")]), type: "RESEARCH" }),
    rejected(PublicationError, "FORBIDDEN"),
  );
  assert.equal(await readAdminPublication(alice, { id: theirs.id }), null);
  await assert.rejects(
    readPublicationDeletion(alice, { id: theirs.id }),
    rejected(PublicationError, "FORBIDDEN"),
  );
  const listed = await listAdminPublications(alice, { query: `Roles ${run}` });
  assert.deepEqual(
    listed.items.map((row) => row.id),
    [own.id],
  );
  assert.equal((await listAdminPublications(carol, { query: `Roles ${run}` })).items.length, 2);
  assert.deepEqual(
    (await listAdminPublications(carol, { query: `Roles ${run}`, mine: true })).items.map(
      (row) => row.id,
    ),
    [theirs.id],
  );

  const published = await applyPublicationChange(alice, {
    action: "publish",
    id: own.id,
    version: 1,
  });
  await assert.rejects(
    applyPublicationChange(alice, {
      action: "showcase",
      id: own.id,
      version: published.version,
      showcased: true,
    }),
    rejected(PublicationError, "FORBIDDEN"),
  );
  await applyPublicationChange(carol, {
    action: "showcase",
    id: own.id,
    version: published.version,
    showcased: true,
  });
});

test("editors manage all content but not members; administrators manage both", async () => {
  const news = await applyContentChange(carol, { ...blog("news"), kind: "news" });
  posts.push(news.id);
  const own = await db.post.findFirstOrThrow({ where: { slug: `roles-${run}-own` } });
  assert.ok(await readAdminContent(carol, { kind: "blog", id: own.id }));
  await applyTaxonomyChange(carol, {
    action: "create-category",
    slug: `roles-${run}-cat`,
    nameZh: "分類",
    nameEn: null,
    position: 0,
  });
  await db.postCategory.deleteMany({ where: { slug: `roles-${run}-cat` } });
  await assert.rejects(listAdminMembers(carol), rejected(MemberError, "FORBIDDEN"));
  assert.ok((await listAdminMembers(admin)).items.length > 0);
  assert.ok(await readAdminContent(admin, { kind: "news", id: news.id }));
});
