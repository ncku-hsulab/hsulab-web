import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import {
  applyContentChange,
  ContentError,
  listAdminContent,
  readAdminContent,
} from "../src/features/content/server/content-admin.functions.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run with: node --import tsx --test test/content-admin.integration.mjs
// All fixture rows are identified by generated IDs and removed after the run.
const db = websiteDb();
const memberId = randomUUID();
const ids = { news: [], blog: [], page: [] };
const slug = `content-test-${randomUUID()}`;
const actor = {
  state: "authenticated",
  issuer: "https://content-test.invalid",
  subject: randomUUID(),
  roles: ["admin"],
  member: { id: memberId, displayName: "Content test admin", title: null },
};

after(async () => {
  try {
    const contentIds = Object.values(ids).flat();
    await db.contentAudit.deleteMany({ where: { contentId: { in: contentIds } } });
    await db.post.deleteMany({ where: { id: { in: [...ids.news, ...ids.blog] } } });
    await db.postCategory.deleteMany({ where: { slug: { startsWith: "content-test-" } } });
    await db.customPage.deleteMany({ where: { id: { in: ids.page } } });
    await db.member.deleteMany({ where: { id: memberId } });
  } finally {
    await db.$disconnect();
  }
});

function rejected(code) {
  return (error) => error instanceof ContentError && error.code === code;
}

test("only a bound website role can change content; writes are versioned and audited", async () => {
  await db.member.create({
    data: {
      id: memberId,
      displayName: "Content test admin",
      centralIssuer: actor.issuer,
      centralSubject: actor.subject,
    },
  });
  const input = {
    action: "create",
    kind: "news",
    slug,
    title: "Test news",
    body: "Plain <script>alert(1)</script> text",
  };
  await assert.rejects(
    applyContentChange({ ...actor, roles: ["member"] }, input),
    rejected("FORBIDDEN"),
  );
  await assert.rejects(
    applyContentChange({ ...actor, member: null }, input),
    rejected("FORBIDDEN"),
  );
  await assert.rejects(
    listAdminContent({ ...actor, roles: ["member"] }, { kind: "news" }),
    rejected("FORBIDDEN"),
  );
  await assert.rejects(listAdminContent({ ...actor, roles: [] }), rejected("FORBIDDEN"));
  await assert.rejects(listAdminContent({ state: "unavailable" }), rejected("UNAVAILABLE"));
  await assert.rejects(
    readAdminContent(null, { kind: "news", id: "missing-id" }),
    rejected("SIGNED_OUT"),
  );
  await assert.rejects(
    applyContentChange(actor, { ...input, status: "PUBLISHED" }),
    rejected("INVALID"),
  );
  await assert.rejects(
    applyContentChange(actor, { ...input, slug: "Bad/Slug" }),
    rejected("INVALID"),
  );
  await assert.rejects(
    applyContentChange(actor, { ...input, title: "x".repeat(181) }),
    rejected("INVALID"),
  );
  await assert.rejects(
    applyContentChange(actor, { ...input, body: "x".repeat(20_001) }),
    rejected("INVALID"),
  );
  assert.equal(await db.contentAudit.count({ where: { actorSubject: actor.subject } }), 0);

  const news = await applyContentChange(actor, input);
  ids.news.push(news.id);
  assert.equal(news.version, 1);
  assert.equal((await readAdminContent(actor, { kind: "news", id: news.id })).body, input.body);
  assert.ok(
    (await listAdminContent(actor)).items.some(
      (item) => item.id === news.id && item.status === "DRAFT",
    ),
  );
  await assert.rejects(applyContentChange(actor, input), rejected("DUPLICATE_SLUG"));
  assert.equal(await db.post.count({ where: { slug } }), 1);

  for (const kind of ["blog", "page"]) {
    const created = await applyContentChange(actor, { ...input, kind });
    ids[kind].push(created.id);
    assert.equal(created.version, 1);
  }

  const updated = await applyContentChange(actor, {
    action: "update",
    kind: "news",
    id: news.id,
    version: 1,
    slug,
    title: "Updated news",
    body: "Updated plain text",
  });
  assert.equal(updated.version, 2);
  await assert.rejects(
    applyContentChange(actor, {
      action: "update",
      kind: "news",
      id: news.id,
      version: 1,
      slug,
      title: "Stale",
      body: "Stale",
    }),
    rejected("CONFLICT"),
  );
  await assert.rejects(
    applyContentChange(
      { ...actor, roles: ["member"] },
      { action: "publish", kind: "news", id: news.id, version: 2 },
    ),
    rejected("FORBIDDEN"),
  );
  assert.equal((await db.post.findUniqueOrThrow({ where: { id: news.id } })).status, "DRAFT");

  const published = await applyContentChange(actor, {
    action: "publish",
    kind: "news",
    id: news.id,
    version: 2,
  });
  assert.equal(published.version, 3);
  assert.equal((await db.post.findUniqueOrThrow({ where: { id: news.id } })).status, "PUBLISHED");
  // Editing a published item saves a draft revision; the public row stays as published.
  const revised = await applyContentChange(actor, {
    action: "update",
    kind: "news",
    id: news.id,
    version: 3,
    slug,
    title: "Revised news",
    body: "Revised plain text",
  });
  assert.equal(revised.version, 4);
  assert.equal((await db.post.findUniqueOrThrow({ where: { id: news.id } })).title, "Updated news");
  await assert.rejects(
    applyContentChange(actor, { action: "publish", kind: "news", id: news.id, version: 4 }),
    rejected("CONFLICT"),
  );
  const unpublished = await applyContentChange(actor, {
    action: "unpublish",
    kind: "news",
    id: news.id,
    version: 4,
  });
  assert.equal(unpublished.version, 5);
  const row = await db.post.findUniqueOrThrow({ where: { id: news.id } });
  assert.equal(row.status, "DRAFT");
  assert.equal(row.publishedAt, null);
  // Taking it down keeps the unpublished changes as the draft.
  assert.equal(row.title, "Revised news");
  assert.equal(await db.contentRevision.count({ where: { postId: news.id } }), 0);
  const audit = await db.contentAudit.findMany({
    where: { kind: "news", contentId: news.id },
    orderBy: { version: "asc" },
  });
  assert.deepEqual(
    audit.map((entry) => [entry.action, entry.version]),
    [
      ["create", 1],
      ["update", 2],
      ["publish", 3],
      ["revise", 4],
      ["unpublish", 5],
    ],
  );
  assert.ok(
    audit.every(
      (entry) =>
        entry.actorIssuer === actor.issuer &&
        entry.actorSubject === actor.subject &&
        entry.actorMemberId === memberId,
    ),
  );
  const history = (await readAdminContent(actor, { kind: "news", id: news.id })).history;
  assert.deepEqual(
    history.map((event) => [event.action, event.version, event.actor]),
    [
      ["unpublish", 5, actor.member.displayName],
      ["revise", 4, actor.member.displayName],
      ["publish", 3, actor.member.displayName],
      ["update", 2, actor.member.displayName],
      ["create", 1, actor.member.displayName],
    ],
  );

  const rich = await applyContentChange(actor, {
    action: "create",
    kind: "blog",
    slug: `${slug}-rich`,
    title: "Rich text test",
    bodyFormat: "RICH_HTML",
    body: '<h2>Heading</h2><p><strong>Bold</strong> <a href="javascript:alert(1)">bad</a> <a href="/news">good</a><script>alert(1)</script></p>',
  });
  ids.blog.push(rich.id);
  const stored = await readAdminContent(actor, { kind: "blog", id: rich.id });
  assert.equal(stored.bodyFormat, "RICH_HTML");
  assert.match(stored.body, /<strong>Bold<\/strong>/);
  assert.match(stored.body, /href="\/news"/);
  assert.doesNotMatch(stored.body, /script|javascript:|alert\(1\)/);
  await applyContentChange(actor, { action: "publish", kind: "blog", id: rich.id, version: 1 });
  await assert.rejects(
    applyContentChange(actor, {
      action: "create",
      kind: "page",
      slug: `${slug}-unsafe`,
      title: "Unsafe",
      bodyFormat: "RICH_HTML",
      body: "<script>alert(1)</script>",
    }),
    rejected("INVALID"),
  );
});

test("content list searches and paginates across kinds without a silent 100-row ceiling", async () => {
  const prefix = `pagination-${randomUUID().slice(0, 8)}`;
  const updatedAt = new Date("2026-01-01T00:00:00.000Z");
  const news = Array.from({ length: 101 }, (_, index) => ({
    id: randomUUID(),
    slug: `${prefix}-news-${index}`,
    title: `${prefix} News ${index}`,
    body: "Test",
    status: index < 20 ? "PUBLISHED" : "DRAFT",
    updatedAt,
  }));
  const blogs = Array.from({ length: 4 }, (_, index) => ({
    id: randomUUID(),
    slug: `${prefix}-blog-${index}`,
    title: `${prefix} Blog ${index}`,
    body: "Test",
    updatedAt,
  }));
  const pages = Array.from({ length: 2 }, (_, index) => ({
    id: randomUUID(),
    slug: `${prefix}-page-${index}`,
    title: `${prefix} Page ${index}`,
    body: "Test",
    updatedAt,
  }));
  ids.news.push(...news.map((row) => row.id));
  ids.blog.push(...blogs.map((row) => row.id));
  ids.page.push(...pages.map((row) => row.id));
  await Promise.all([
    db.post.createMany({ data: news.map((row) => ({ ...row, kind: "NEWS" })) }),
    db.post.createMany({ data: blogs.map((row) => ({ ...row, kind: "BLOG" })) }),
    db.customPage.createMany({ data: pages }),
  ]);

  const found = [];
  let cursor = null;
  for (let page = 0; page < 6; page += 1) {
    const result = await listAdminContent(actor, { query: prefix, cursor });
    found.push(...result.items);
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  assert.equal(found.length, 107);
  assert.equal(new Set(found.map((row) => `${row.kind}:${row.id}`)).size, 107);
  assert.deepEqual(
    found.map((row) => row.kind),
    [...Array(4).fill("blog"), ...Array(101).fill("news"), ...Array(2).fill("page")],
  );
  assert.equal(cursor, null);
  const publishedNews = await listAdminContent(actor, {
    kind: "news",
    status: "PUBLISHED",
    query: prefix.toUpperCase(),
  });
  assert.equal(publishedNews.items.length, 20);
  assert.equal(publishedNews.nextCursor, null);
  await assert.rejects(listAdminContent(actor, { query: "x".repeat(101) }), rejected("INVALID"));
});

test("posts keep authors, organisation and one translation per language", async () => {
  const category = await db.postCategory.create({
    data: { slug: `content-test-${randomUUID().slice(0, 8)}`, nameZh: "測試分類" },
  });
  const created = await applyContentChange(actor, {
    action: "create",
    kind: "blog",
    slug: `${slug}-organised`,
    title: "Organised post",
    body: "<p>Body</p>",
    bodyFormat: "RICH_HTML",
    categoryId: category.id,
    tags: ["Vision", "vision", "sports"],
  });
  ids.blog.push(created.id);
  let item = await readAdminContent(actor, { kind: "blog", id: created.id });
  // The writer is the default author; tags are de-duplicated case-insensitively.
  assert.deepEqual(
    item.authors.map((author) => author.memberId),
    [memberId],
  );
  assert.deepEqual(item.tags.sort(), ["Vision", "sports"].sort());
  assert.equal(item.categoryId, category.id);
  assert.equal(item.locale, "zh");

  await assert.rejects(
    applyContentChange(actor, {
      action: "update",
      kind: "blog",
      id: created.id,
      version: 1,
      slug: item.slug,
      title: item.title,
      body: item.body,
      bodyFormat: "RICH_HTML",
      authors: [{ memberId, externalName: "Both" }],
    }),
    rejected("INVALID"),
  );
  await assert.rejects(
    applyContentChange(actor, {
      action: "update",
      kind: "blog",
      id: created.id,
      version: 1,
      slug: item.slug,
      title: item.title,
      body: item.body,
      bodyFormat: "RICH_HTML",
      categoryId: "missing-category-id",
    }),
    rejected("INVALID"),
  );

  const translation = await applyContentChange(actor, {
    action: "translate",
    kind: "blog",
    id: created.id,
    version: 1,
  });
  ids.blog.push(translation.id);
  const english = await readAdminContent(actor, { kind: "blog", id: translation.id });
  assert.equal(english.locale, "en");
  assert.equal(english.slug, item.slug);
  assert.equal(english.categoryId, category.id);
  assert.equal(english.status, "DRAFT");
  item = await readAdminContent(actor, { kind: "blog", id: created.id });
  assert.deepEqual(
    item.translations.map((entry) => entry.locale),
    ["en"],
  );
  await assert.rejects(
    applyContentChange(actor, { action: "translate", kind: "blog", id: created.id, version: 1 }),
    rejected("TRANSLATION_EXISTS"),
  );

  // The list shows the article once, carrying both languages; either title finds it.
  await db.post.update({ where: { id: translation.id }, data: { title: "English only title" } });
  const listed = await listAdminContent(actor, { kind: "blog", query: item.slug });
  assert.deepEqual(
    listed.items.map((entry) => entry.id),
    [created.id],
  );
  assert.deepEqual(
    listed.items[0].languages.map((entry) => [entry.locale, entry.status]),
    [
      ["zh", item.status],
      ["en", "DRAFT"],
    ],
  );
  const byEnglish = await listAdminContent(actor, { kind: "blog", query: "English only title" });
  assert.deepEqual(
    byEnglish.items.map((entry) => entry.id),
    [created.id],
  );
});
