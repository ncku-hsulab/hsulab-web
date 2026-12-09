import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import {
  applyContentChange,
  ContentError,
  listAdminContent,
  readAdminContent,
  readDraftDeletion,
} from "../src/features/content/server/content-admin.functions.ts";
import { readPublicPost } from "../src/features/content/server/public-posts.functions.ts";
import { readPublishedPage } from "../src/features/content/server/public-detail.functions.ts";
import { searchPublicContent } from "../src/features/search/server/public-search.functions.ts";
import { publishedSitemapEntries } from "../src/features/site/server/sitemap.server.ts";
import { contentImageAccess } from "../src/features/rich-text/server/content-images.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Draft revisions of published content against the real database. Fixture rows use generated
// IDs and a test-only issuer, and are removed after the run.
const db = websiteDb();
const run = randomUUID().slice(0, 8);
const issuer = "https://revisions-test.invalid";
const people = {
  editor: { id: randomUUID(), subject: randomUUID(), roles: ["editor"] },
  author: { id: randomUUID(), subject: randomUUID(), roles: ["member"] },
  coauthor: { id: randomUUID(), subject: randomUUID(), roles: ["member"] },
  outsider: { id: randomUUID(), subject: randomUUID(), roles: ["member"] },
};
const identity = (person) => ({
  state: "authenticated",
  issuer,
  subject: person.subject,
  roles: person.roles,
  member: { id: person.id, displayName: `Revisions ${person.roles[0]}`, title: null },
});
const created = { posts: [], pages: [], images: [] };
const memberIds = Object.values(people).map((person) => person.id);

after(async () => {
  try {
    const ids = [...created.posts, ...created.pages];
    await db.contentAudit.deleteMany({ where: { contentId: { in: ids } } });
    await db.notification.deleteMany({ where: { recipientId: { in: memberIds } } });
    await db.contentImageUse.deleteMany({ where: { subjectId: { in: ids } } });
    await db.contentImage.deleteMany({ where: { id: { in: created.images } } });
    await db.post.deleteMany({ where: { id: { in: created.posts } } });
    await db.customPage.deleteMany({ where: { id: { in: created.pages } } });
    await db.member.deleteMany({ where: { id: { in: memberIds } } });
  } finally {
    await db.$disconnect();
  }
});

const rejected = (code) => (error) => error instanceof ContentError && error.code === code;

/** The stored row's version, for the next change. */
async function versionOf(kind, id) {
  const row = await (kind === "page" ? db.customPage : db.post).findUniqueOrThrow({
    where: { id },
  });
  return row.version;
}
async function act(person, kind, id, action, extra = {}) {
  return applyContentChange(identity(person), {
    action,
    kind,
    id,
    version: await versionOf(kind, id),
    ...extra,
  });
}
async function edit(person, kind, id, fields) {
  const item = await readAdminContent(identity(people.editor), { kind, id });
  return act(person, kind, id, "update", {
    slug: item.slug,
    title: item.title,
    body: item.body,
    bodyFormat: item.bodyFormat,
    ...fields,
  });
}

test("setup", async () => {
  for (const person of Object.values(people))
    await db.member.create({
      data: {
        id: person.id,
        displayName: `Revisions ${person.roles[0]}`,
        centralIssuer: issuer,
        centralSubject: person.subject,
        isListed: false,
      },
    });
});

test("a published post is edited as a draft revision; visitors keep the published version", async () => {
  const slug = `rev-${run}`;
  const post = await applyContentChange(identity(people.author), {
    action: "create",
    kind: "blog",
    slug,
    title: "Published title",
    body: "<p>Published body</p>",
    bodyFormat: "RICH_HTML",
    authors: [
      { memberId: people.author.id, externalName: null },
      { memberId: people.coauthor.id, externalName: null },
    ],
  });
  created.posts.push(post.id);
  await act(people.author, "blog", post.id, "publish");
  const before = await db.post.findUniqueOrThrow({ where: { id: post.id } });
  const sitemapBefore = JSON.stringify(await publishedSitemapEntries());

  // Saving: a revision, sanitised, with the item's version moved on but not its updatedAt.
  const saved = await edit(people.author, "blog", post.id, {
    title: "Revised title",
    body: '<p>Revised body <a href="javascript:alert(1)">x</a></p><script>alert(1)</script>',
    tags: ["revision"],
  });
  assert.equal(saved.version, before.version + 1);
  const row = await db.post.findUniqueOrThrow({ where: { id: post.id } });
  assert.equal(row.title, "Published title");
  assert.equal(row.body, "<p>Published body</p>");
  assert.equal(row.status, "PUBLISHED");
  assert.equal(row.updatedAt.getTime(), before.updatedAt.getTime());
  assert.equal(row.version, saved.version);
  assert.equal(JSON.stringify(await publishedSitemapEntries()), sitemapBefore);

  const publicPost = await readPublicPost({ kind: "blog", slug, locale: "zh" });
  assert.equal(publicPost.title, "Published title");
  assert.match(JSON.stringify(publicPost), /Published body/);
  assert.doesNotMatch(JSON.stringify(publicPost), /Revised/);
  const found = await searchPublicContent({ q: "Revised body", type: "blog", page: 1 });
  assert.equal(found.items.length, 0, "search never reads a revision");

  const opened = await readAdminContent(identity(people.author), { kind: "blog", id: post.id });
  assert.equal(opened.title, "Revised title");
  assert.doesNotMatch(opened.body, /script|javascript:/);
  assert.deepEqual(opened.tags, ["revision"]);
  assert.deepEqual(opened.published, { slug, title: "Published title", locale: "zh" });
  assert.equal(opened.revision.editor, "Revisions member");
  assert.equal(opened.version, saved.version);
  const listed = await listAdminContent(identity(people.author), { kind: "blog" });
  const entry = listed.items.find((item) => item.id === post.id);
  assert.equal(entry.revision, true);
  assert.equal(entry.title, "Published title");
  assert.equal(entry.languages[0].revision, true);

  // Saving again replaces the revision; a stale version conflicts.
  await assert.rejects(
    applyContentChange(identity(people.author), {
      action: "update",
      kind: "blog",
      id: post.id,
      version: before.version,
      slug,
      title: "Stale",
      body: "<p>Stale</p>",
      bodyFormat: "RICH_HTML",
    }),
    rejected("CONFLICT"),
  );
  await edit(people.coauthor, "blog", post.id, { body: "<p>Second revision</p>" });
  assert.equal(await db.contentRevision.count({ where: { postId: post.id } }), 1);
  // Organisation fields the second save left out are kept from the revision.
  assert.deepEqual(
    (await readAdminContent(identity(people.editor), { kind: "blog", id: post.id })).tags,
    ["revision"],
  );

  // Publishing a draft is not how a published item changes.
  await assert.rejects(act(people.author, "blog", post.id, "publish"), rejected("CONFLICT"));

  // Others' items stay out of reach, whatever the action.
  for (const action of ["publish-update", "discard"])
    await assert.rejects(act(people.outsider, "blog", post.id, action), rejected("FORBIDDEN"));
  await assert.rejects(
    edit(people.outsider, "blog", post.id, { title: "Hijack" }),
    rejected("FORBIDDEN"),
  );

  // 發布更新: one transaction moves the row, slug history and notifications.
  const newSlug = `rev-${run}-renamed`;
  await edit(people.author, "blog", post.id, { slug: newSlug, title: "Updated title" });
  assert.equal((await db.post.findUniqueOrThrow({ where: { id: post.id } })).slug, slug);
  const updated = await act(people.author, "blog", post.id, "publish-update");
  const after = await db.post.findUniqueOrThrow({ where: { id: post.id } });
  assert.equal(after.version, updated.version);
  assert.equal(after.title, "Updated title");
  assert.equal(after.slug, newSlug);
  assert.equal(after.body, "<p>Second revision</p>");
  assert.equal(after.status, "PUBLISHED");
  assert.equal(after.publishedAt.getTime(), before.publishedAt.getTime());
  assert.ok(after.updatedAt > before.updatedAt);
  assert.equal(await db.contentRevision.count({ where: { postId: post.id } }), 0);
  assert.deepEqual(
    (await db.postTag.findMany({ where: { postId: post.id } })).map((row) => row.tag),
    ["revision"],
  );
  const redirected = await readPublicPost({ kind: "blog", slug, locale: "zh" });
  assert.equal(redirected.slug, newSlug, "the old address leads to the new one");
  assert.ok(JSON.stringify(await publishedSitemapEntries()).includes(newSlug));
  assert.equal(
    await db.notification.count({
      where: {
        recipientId: people.coauthor.id,
        topic: "collaboration.update_published",
        subjectId: post.id,
      },
    }),
    1,
  );
  assert.ok(
    await db.realtimeEvent.findFirst({
      where: { kind: "notifications", memberIds: { has: people.coauthor.id } },
    }),
    "the co-author's open pages hear about it",
  );
  assert.equal(
    await db.notification.count({ where: { recipientId: people.author.id, subjectId: post.id } }),
    1,
    "the actor hears only about the co-author's edit, never about their own",
  );
  await assert.rejects(
    act(people.author, "blog", post.id, "publish-update"),
    rejected("CONFLICT"),
    "nothing left to publish",
  );

  // 捨棄變更 drops the revision and leaves the public row alone.
  await edit(people.author, "blog", post.id, { title: "Throwaway" });
  const kept = await db.post.findUniqueOrThrow({ where: { id: post.id } });
  const discarded = await act(people.author, "blog", post.id, "discard");
  const untouched = await db.post.findUniqueOrThrow({ where: { id: post.id } });
  assert.equal(discarded.version, kept.version + 1);
  assert.equal(untouched.title, "Updated title");
  assert.equal(untouched.updatedAt.getTime(), kept.updatedAt.getTime());
  assert.equal(await db.contentRevision.count({ where: { postId: post.id } }), 0);
  assert.equal(
    (await readAdminContent(identity(people.author), { kind: "blog", id: post.id })).revision,
    null,
  );
  await assert.rejects(act(people.author, "blog", post.id, "discard"), rejected("CONFLICT"));

  const audit = await db.contentAudit.findMany({
    where: { contentId: post.id },
    orderBy: { version: "asc" },
    select: { action: true, actorMemberId: true },
  });
  assert.deepEqual(
    audit.map((row) => row.action),
    ["create", "publish", "revise", "revise", "revise", "publish-update", "revise", "discard"],
  );
  assert.equal(audit[3].actorMemberId, people.coauthor.id);
});

test("a revision is held to the publishing rules when it is published", async () => {
  const post = await applyContentChange(identity(people.editor), {
    action: "create",
    kind: "news",
    slug: `rev-${run}-news`,
    title: "News",
    body: "<p>News</p>",
    bodyFormat: "RICH_HTML",
  });
  created.posts.push(post.id);
  await act(people.editor, "news", post.id, "publish");
  // Members never edit news, published or not.
  await assert.rejects(edit(people.author, "news", post.id, { title: "x" }), rejected("FORBIDDEN"));

  // An image placed only in a revision stays private until the update is published.
  const imageId = `c${randomUUID().replaceAll("-", "").slice(0, 24)}`;
  created.images.push(imageId);
  await db.contentImage.create({
    data: {
      id: imageId,
      uploaderId: people.editor.id,
      storageKey: `content/${imageId}.webp`,
      width: 1200,
      height: 900,
      bytes: 1000,
    },
  });
  const img = (alt) =>
    `<p>News</p><img src="/media/content/${imageId}"${alt ? ` alt="${alt}"` : ""} width="1200" height="900">`;
  await edit(people.editor, "news", post.id, { body: img("") });
  assert.equal(await contentImageAccess(imageId, null), null);
  assert.equal(
    await contentImageAccess(imageId, { memberId: people.outsider.id, level: "member" }),
    null,
  );
  assert.equal(
    (await contentImageAccess(imageId, { memberId: people.editor.id, level: "editor" })).public,
    false,
  );
  // The deletion review counts the revision and its image once.
  const impact = await readDraftDeletion(identity(people.editor), { kind: "news", id: post.id });
  assert.equal(impact.counts.revision, 1);
  assert.equal(impact.counts.images, 1, JSON.stringify(impact.counts));

  await assert.rejects(act(people.editor, "news", post.id, "publish-update"), (error) => {
    assert.ok(error instanceof ContentError && error.code === "ALT_REQUIRED");
    assert.deepEqual(
      error.missingAlt.map((entry) => entry.position),
      [1],
    );
    return true;
  });
  await edit(people.editor, "news", post.id, { body: img("A test card") });
  await act(people.editor, "news", post.id, "publish-update");
  assert.equal((await contentImageAccess(imageId, null)).public, true);
  assert.equal(
    await db.contentImageUse.count({ where: { imageId, subjectKind: "news-revision" } }),
    0,
  );

  // A category deleted while a revision refers to it is dropped, as on a stored post.
  const category = await db.postCategory.create({
    data: { slug: `rev-${run}-category`, nameZh: "測試分類" },
  });
  await edit(people.editor, "news", post.id, { categoryId: category.id });
  await db.postCategory.delete({ where: { id: category.id } });
  assert.equal(
    (await readAdminContent(identity(people.editor), { kind: "news", id: post.id })).categoryId,
    null,
  );
  await act(people.editor, "news", post.id, "publish-update");
  assert.equal((await db.post.findUniqueOrThrow({ where: { id: post.id } })).categoryId, null);
  // An unknown reference is refused when the revision is saved.
  await assert.rejects(
    edit(people.editor, "news", post.id, { categoryId: "missing-category-id" }),
    rejected("INVALID"),
  );
});

test("translations: a renamed address moves the group only when the update is published", async () => {
  const slug = `rev-${run}-group`;
  const zh = await applyContentChange(identity(people.editor), {
    action: "create",
    kind: "blog",
    slug,
    title: "中文",
    body: "<p>中文</p>",
    bodyFormat: "RICH_HTML",
  });
  created.posts.push(zh.id);
  await act(people.editor, "blog", zh.id, "publish");
  // The translation copies what the editor shows: the revision.
  await edit(people.editor, "blog", zh.id, { title: "中文（修訂）" });
  const en = await act(people.editor, "blog", zh.id, "translate");
  created.posts.push(en.id);
  const copy = await db.post.findUniqueOrThrow({ where: { id: en.id } });
  assert.equal(copy.title, "中文（修訂）");
  assert.equal(copy.slug, slug);
  await act(people.editor, "blog", en.id, "publish");
  // The English version has its own revision at the group's address.
  await edit(people.editor, "blog", en.id, { title: "English (revised)" });

  // Taking an address another item owns is refused at save and at publish.
  const other = await applyContentChange(identity(people.editor), {
    action: "create",
    kind: "blog",
    slug: `rev-${run}-taken`,
    title: "Other",
    body: "<p>Other</p>",
    bodyFormat: "RICH_HTML",
  });
  created.posts.push(other.id);
  await assert.rejects(
    edit(people.editor, "blog", zh.id, { slug: `rev-${run}-taken` }),
    rejected("DUPLICATE_SLUG"),
  );
  // Switching to a language the group already has is refused too.
  await assert.rejects(
    edit(people.editor, "blog", zh.id, { locale: "en" }),
    rejected("DUPLICATE_SLUG"),
  );

  await edit(people.editor, "blog", zh.id, { slug: `${slug}-new` });
  assert.equal((await db.post.findUniqueOrThrow({ where: { id: en.id } })).slug, slug);
  const enVersion = await versionOf("blog", en.id);
  await act(people.editor, "blog", zh.id, "publish-update");
  const sibling = await db.post.findUniqueOrThrow({ where: { id: en.id } });
  assert.equal(sibling.slug, `${slug}-new`);
  assert.equal(sibling.version, enVersion + 1, "the sibling's open editor conflicts");
  // The sibling's revision follows the move, so publishing it does not move it back.
  const enOpened = await readAdminContent(identity(people.editor), { kind: "blog", id: en.id });
  assert.equal(enOpened.slug, `${slug}-new`);
  assert.equal(enOpened.title, "English (revised)");
  for (const locale of ["zh", "en"]) {
    const post = await readPublicPost({ kind: "blog", slug, locale });
    assert.equal(post.slug, `${slug}-new`);
    assert.equal(post.locale, locale);
  }
  await act(people.editor, "blog", en.id, "publish-update");
  assert.equal((await db.post.findUniqueOrThrow({ where: { id: en.id } })).slug, `${slug}-new`);
});

test("custom pages: visibility changes wait for 發布更新; unpublish keeps the changes as the draft", async () => {
  const slug = `rev-${run}-page`;
  const page = await applyContentChange(identity(people.editor), {
    action: "create",
    kind: "page",
    slug,
    title: "Public page",
    body: "<p>Public</p>",
    bodyFormat: "RICH_HTML",
  });
  created.pages.push(page.id);
  await act(people.editor, "page", page.id, "publish");
  // Members never edit pages.
  await assert.rejects(edit(people.author, "page", page.id, { title: "x" }), rejected("FORBIDDEN"));
  await edit(people.editor, "page", page.id, {
    title: "Internal page",
    visibility: "INTERNAL",
    slug: `${slug}-internal`,
  });
  const visible = await readPublishedPage(slug, null);
  assert.equal(visible.item.title, "Public page");
  assert.equal(await db.customPage.count({ where: { id: page.id, visibility: "PUBLIC" } }), 1);
  // Another page cannot take the address the revision asks for.
  await assert.rejects(
    applyContentChange(identity(people.editor), {
      action: "create",
      kind: "page",
      slug,
      title: "Squatter",
      body: "<p>x</p>",
      bodyFormat: "RICH_HTML",
    }),
    rejected("DUPLICATE_SLUG"),
  );

  await act(people.editor, "page", page.id, "unpublish");
  const draft = await db.customPage.findUniqueOrThrow({ where: { id: page.id } });
  assert.equal(draft.status, "DRAFT");
  assert.equal(draft.title, "Internal page");
  assert.equal(draft.visibility, "INTERNAL");
  assert.equal(draft.slug, `${slug}-internal`);
  assert.equal(await db.contentRevision.count({ where: { pageId: page.id } }), 0);
  // Anonymous: a missing page answers like an internal one, so it reads as a sign-in prompt.
  assert.equal((await readPublishedPage(slug, null)).state, "login");
  // The published address is remembered for the page; republished, it redirects.
  assert.equal(await db.pageSlugHistory.count({ where: { slug, pageId: page.id } }), 1);

  // Deleting a published page with a revision removes the revision with it.
  await edit(people.editor, "page", page.id, { visibility: "PUBLIC" });
  await act(people.editor, "page", page.id, "publish");
  await edit(people.editor, "page", page.id, { title: "Doomed" });
  const impact = await readDraftDeletion(identity(people.editor), { kind: "page", id: page.id });
  assert.equal(impact.counts.revision, 1);
  await applyContentChange(identity(people.editor), {
    action: "delete",
    kind: "page",
    id: page.id,
    version: impact.version,
    impactKey: impact.impactKey,
  });
  assert.equal(await db.contentRevision.count({ where: { pageId: page.id } }), 0);
});
