import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import sharp from "sharp";
import {
  applyContentChange,
  ContentError,
  readDraftDeletion,
} from "../src/features/content/server/content-admin.functions.ts";
import {
  applyPublicationChange,
  PublicationError,
} from "../src/features/publications/server/publication-admin.functions.ts";
import {
  contentImageAccess,
  storeContentImage,
} from "../src/features/rich-text/server/content-images.server.ts";
import { collectContentImages } from "../src/features/rich-text/server/content-image-gc.server.ts";
import { readPublicPost } from "../src/features/content/server/public-posts.functions.ts";
import { readObject } from "../src/server/object-storage.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Upload → attach → draft visibility → publish → public access → delete → cleanup, against
// the local database and S3 (RustFS). Fixture rows use generated IDs and are removed after.
const db = websiteDb();
const run = randomUUID().slice(0, 8);
const issuer = "https://content-images-test.invalid";
const people = {
  author: { id: randomUUID(), roles: ["member"] },
  other: { id: randomUUID(), roles: ["member"] },
  editor: { id: randomUUID(), roles: ["editor"] },
  admin: { id: randomUUID(), roles: ["admin"] },
};
const identity = (person) => ({
  state: "authenticated",
  issuer,
  subject: person.id,
  roles: person.roles,
  member: { id: person.id, displayName: "Image test", title: null },
});
const viewer = (person) => ({ memberId: person.id, level: person.roles[0] });
const created = { posts: [], publications: [], images: [] };

after(async () => {
  try {
    const ids = [...created.posts, ...created.publications];
    await db.contentAudit.deleteMany({ where: { contentId: { in: ids } } });
    await db.post.deleteMany({ where: { id: { in: created.posts } } });
    await db.publication.deleteMany({ where: { id: { in: created.publications } } });
    await db.contentImageUse.deleteMany({ where: { subjectId: { in: ids } } });
    // Anything the test left behind goes through the real cleanup.
    await db.contentImage.updateMany({
      where: { id: { in: created.images } },
      data: { orphanedAt: new Date(0) },
    });
    await collectContentImages(new Date(), 500);
    await db.member.deleteMany({ where: { id: { in: Object.values(people).map((p) => p.id) } } });
  } finally {
    await db.$disconnect();
  }
});

async function upload(person, color = "#557a3c") {
  const bytes = await sharp({
    create: { width: 1200, height: 900, channels: 3, background: color },
  })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "must-not-survive" } } })
    .toBuffer();
  const image = await storeContentImage(identity(person), bytes);
  created.images.push(image.id);
  return image;
}
const img = (image, alt) =>
  `<img src="${image.url}"${alt ? ` alt="${alt}"` : ""} width="${image.width}" height="${image.height}">`;
const uses = (subjectId) =>
  db.contentImageUse.findMany({ where: { subjectId }, select: { imageId: true } });

test("images follow their post: private draft, alt checked on publish, public, then cleaned up", async () => {
  await db.member.createMany({
    data: Object.values(people).map((person) => ({
      id: person.id,
      displayName: `Image test ${person.roles[0]}`,
      centralIssuer: issuer,
      centralSubject: person.id,
    })),
  });
  const mine = await upload(people.author);
  const theirs = await upload(people.other, "#223344");
  assert.match(mine.url, /^\/media\/content\/c[a-z0-9]{24}$/);
  assert.deepEqual([mine.width, mine.height], [1200, 900]);
  const stored = await db.contentImage.findUniqueOrThrow({ where: { id: mine.id } });
  assert.equal(stored.uploaderId, people.author.id);
  assert.notEqual(stored.orphanedAt, null, "unused until a body is saved");
  const object = await readObject(stored.storageKey);
  const meta = await sharp(Buffer.from(object)).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined);

  // Before any body uses it: the uploader and administrators only.
  assert.equal(await contentImageAccess(mine.id, null), null);
  assert.equal(await contentImageAccess(mine.id, viewer(people.other)), null);
  assert.equal(await contentImageAccess(mine.id, viewer(people.editor)), null);
  assert.equal((await contentImageAccess(mine.id, viewer(people.author)))?.public, false);
  assert.equal((await contentImageAccess(mine.id, viewer(people.admin)))?.public, false);

  // A draft keeps the author's own upload and silently drops someone else's private one.
  const post = await applyContentChange(identity(people.author), {
    action: "create",
    kind: "blog",
    slug: `image-test-${run}`,
    title: "Image test",
    body: `<p>Figure</p>${img(mine)}${img(theirs, "Not mine")}`,
    bodyFormat: "RICH_HTML",
  });
  created.posts.push(post.id);
  const row = await db.post.findUniqueOrThrow({ where: { id: post.id } });
  assert.equal(row.body, `<p>Figure</p>${img(mine)}`);
  assert.deepEqual(await uses(post.id), [{ imageId: mine.id }]);
  assert.equal(
    (await db.contentImage.findUniqueOrThrow({ where: { id: mine.id } })).orphanedAt,
    null,
  );

  // Draft: its editors see the image, visitors and other members do not.
  assert.equal(await contentImageAccess(mine.id, null), null);
  assert.equal(await contentImageAccess(mine.id, viewer(people.other)), null);
  assert.equal((await contentImageAccess(mine.id, viewer(people.editor)))?.public, false);
  // Another member cannot borrow the private image into their own post either.
  const borrowed = await applyContentChange(identity(people.other), {
    action: "create",
    kind: "blog",
    slug: `image-borrow-${run}`,
    title: "Borrowed",
    body: `<p>Copy</p>${img(mine, "Copied")}`,
    bodyFormat: "RICH_HTML",
  });
  created.posts.push(borrowed.id);
  assert.deepEqual(await uses(borrowed.id), []);

  // Publishing needs alt text; a draft save without it was fine.
  await assert.rejects(
    applyContentChange(identity(people.author), {
      action: "publish",
      kind: "blog",
      id: post.id,
      version: post.version,
    }),
    (error) =>
      error instanceof ContentError &&
      error.code === "ALT_REQUIRED" &&
      error.missingAlt.length === 1 &&
      error.missingAlt[0].id === mine.id &&
      error.missingAlt[0].position === 1,
  );
  const saved = await applyContentChange(identity(people.author), {
    action: "update",
    kind: "blog",
    id: post.id,
    version: post.version,
    slug: `image-test-${run}`,
    title: "Image test",
    body: `<p>Figure</p>${img(mine, "Green test card")}`,
    bodyFormat: "RICH_HTML",
  });
  const published = await applyContentChange(identity(people.author), {
    action: "publish",
    kind: "blog",
    id: post.id,
    version: saved.version,
  });

  // Public: anyone may load it, and the published page renders it lazily with its size.
  assert.equal((await contentImageAccess(mine.id, null))?.public, true);
  const page = await readPublicPost({ kind: "blog", slug: `image-test-${run}`, locale: "zh" });
  assert.match(
    page.body,
    new RegExp(
      `<img src="${mine.url}" alt="Green test card" width="1200" height="900" loading="lazy" decoding="async">`,
    ),
  );
  // Once public, another member may place it in their own draft.
  const reused = await applyContentChange(identity(people.other), {
    action: "update",
    kind: "blog",
    id: borrowed.id,
    version: borrowed.version,
    slug: `image-borrow-${run}`,
    title: "Borrowed",
    body: `<p>Copy</p>${img(mine, "Copied")}`,
    bodyFormat: "RICH_HTML",
  });
  assert.deepEqual(await uses(borrowed.id), [{ imageId: mine.id }]);

  // Unpublishing makes it private again (the other draft does not make it public).
  const unpublished = await applyContentChange(identity(people.author), {
    action: "unpublish",
    kind: "blog",
    id: post.id,
    version: published.version,
  });
  assert.equal(await contentImageAccess(mine.id, null), null);
  assert.equal((await contentImageAccess(mine.id, viewer(people.other)))?.public, false);

  // The deletion review lists the shared image; deleting the post keeps it for the other one.
  const impact = await readDraftDeletion(identity(people.author), { kind: "blog", id: post.id });
  assert.equal(impact.counts.images, 0);
  assert.equal(impact.counts.sharedImages, 1);
  await applyContentChange(identity(people.author), {
    action: "delete",
    kind: "blog",
    id: post.id,
    version: unpublished.version,
    impactKey: impact.impactKey,
  });
  assert.deepEqual(await uses(post.id), []);
  assert.equal(
    (await db.contentImage.findUniqueOrThrow({ where: { id: mine.id } })).orphanedAt,
    null,
  );

  // Removing it from the last body starts the countdown; cleanup waits 24 hours.
  await applyContentChange(identity(people.other), {
    action: "update",
    kind: "blog",
    id: borrowed.id,
    version: reused.version,
    slug: `image-borrow-${run}`,
    title: "Borrowed",
    body: "<p>No image now</p>",
    bodyFormat: "RICH_HTML",
  });
  const orphaned = await db.contentImage.findUniqueOrThrow({ where: { id: mine.id } });
  assert.notEqual(orphaned.orphanedAt, null);
  await collectContentImages(new Date());
  assert.ok(await db.contentImage.findUnique({ where: { id: mine.id } }), "kept within 24 h");
  const later = new Date(Date.now() + 25 * 60 * 60 * 1000);
  const { deleted } = await collectContentImages(later, 500);
  assert.ok(deleted >= 2, "both test uploads are gone");
  assert.equal(await db.contentImage.findUnique({ where: { id: mine.id } }), null);
  assert.equal(await readObject(orphaned.storageKey), null);
});

test("text and links that name an upload never make it used or public (audit PoC)", async () => {
  // A private upload of another member, whose id the attacker learned somewhere.
  const victim = await upload(people.other, "#884422");
  const body = `<p>see ${victim.url}</p><p><a href="${victim.url}">x</a></p>`;
  const attacker = await applyContentChange(identity(people.author), {
    action: "create",
    kind: "blog",
    slug: `image-poc-${run}`,
    title: "Mention only",
    body,
    bodyFormat: "RICH_HTML",
  });
  created.posts.push(attacker.id);
  const row = await db.post.findUniqueOrThrow({ where: { id: attacker.id } });
  assert.match(row.body, new RegExp(victim.url), "the text and link survive sanitising");
  assert.deepEqual(await uses(attacker.id), [], "but they create no image use");
  assert.equal(await contentImageAccess(victim.id, null), null);
  assert.equal(await contentImageAccess(victim.id, viewer(people.author)), null);
  // Publishing the attacker's post does not expose the victim's image either.
  const saved = await applyContentChange(identity(people.author), {
    action: "update",
    kind: "blog",
    id: attacker.id,
    version: attacker.version,
    slug: `image-poc-${run}`,
    title: "Mention only",
    body,
    bodyFormat: "RICH_HTML",
  });
  await applyContentChange(identity(people.author), {
    action: "publish",
    kind: "blog",
    id: attacker.id,
    version: saved.version,
  });
  assert.deepEqual(await uses(attacker.id), []);
  assert.equal(await contentImageAccess(victim.id, null), null);
});

test("research outputs check both bodies; uploads are limited per member", async () => {
  const image = await upload(people.author);
  const draft = await applyPublicationChange(identity(people.author), {
    action: "create",
    title: `Image output ${run}`,
    type: "RESEARCH",
    year: 2026,
    venue: "",
    doi: null,
    summary: "",
    body: "<p>中文內容</p>",
    bodyEn: `<p>English</p>${img(image)}`,
    progress: "",
    projectUrl: null,
    fullTextUrl: null,
    codeUrl: null,
    titleEn: "",
    summaryEn: "",
    progressEn: "",
    authors: [{ memberId: people.author.id, externalName: null }],
  });
  created.publications.push(draft.id);
  assert.deepEqual(await uses(draft.id), [{ imageId: image.id }]);
  await assert.rejects(
    applyPublicationChange(identity(people.author), {
      action: "publish",
      id: draft.id,
      version: draft.version,
    }),
    (error) =>
      error instanceof PublicationError &&
      error.code === "ALT_REQUIRED" &&
      error.missingAlt[0].field === "bodyEn",
  );
  const impact = await db.$transaction((tx) =>
    tx.contentImageUse.count({ where: { subjectKind: "publication", subjectId: draft.id } }),
  );
  assert.equal(impact, 1);

  // The hourly limit counts this member's recent uploads.
  await db.contentImage.createMany({
    data: Array.from({ length: 60 }, (_, index) => ({
      id: `c${run.replace(/[^a-z0-9]/g, "0")}${String(index).padStart(16, "0")}`,
      uploaderId: people.other.id,
      storageKey: `content/limit-test-${run}-${index}.webp`,
      width: 1,
      height: 1,
      bytes: 1,
    })),
  });
  try {
    await assert.rejects(upload(people.other), (error) => error.code === "RATE_LIMIT");
  } finally {
    await db.contentImage.deleteMany({
      where: { storageKey: { startsWith: `content/limit-test-${run}-` } },
    });
  }
});
