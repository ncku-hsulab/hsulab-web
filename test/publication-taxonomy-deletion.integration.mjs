import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { setTimeout } from "node:timers/promises";
import pg from "pg";
import { websiteDb } from "../src/server/db.server.ts";
import {
  applyPublicationChange,
  readPublicationDeletion,
} from "../src/features/publications/server/publication-admin.functions.ts";
import { applyTaxonomyChange } from "../src/features/content/server/post-taxonomy.functions.ts";

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.port, "55433");
const db = websiteDb();
const ids = { members: [], publications: [], posts: [], pages: [], categories: [], series: [] };
const actor = {
  state: "authenticated",
  issuer: "https://deletion-regression.invalid",
  subject: randomUUID(),
  roles: ["admin"],
  member: { id: randomUUID(), displayName: "Deletion regression", title: null },
};
const rejected = (code) => (error) => error.code === code;
before(async () => {
  await db.member.create({
    data: {
      id: actor.member.id,
      displayName: actor.member.displayName,
      centralIssuer: actor.issuer,
      centralSubject: actor.subject,
    },
  });
  ids.members.push(actor.member.id);
});
after(async () => {
  try {
    await db.post.deleteMany({ where: { id: { in: ids.posts } } });
    await db.customPage.deleteMany({ where: { id: { in: ids.pages } } });
    await db.publication.deleteMany({ where: { id: { in: ids.publications } } });
    await db.postCategory.deleteMany({ where: { id: { in: ids.categories } } });
    await db.postSeries.deleteMany({ where: { id: { in: ids.series } } });
    await db.contentAudit.deleteMany({ where: { actorSubject: actor.subject } });
    await db.member.deleteMany({ where: { id: { in: ids.members } } });
  } finally {
    await db.$disconnect();
  }
});
async function publication(type = "PROJECT") {
  const row = await applyPublicationChange(actor, {
    action: "create",
    type,
    title: "Local deletion fixture",
    titleEn: "English fixture",
    venue: "Local fixture",
    year: 2026,
    doi: null,
    authors: [
      { memberId: actor.member.id, externalName: null },
      { memberId: null, externalName: "External author" },
    ],
  });
  ids.publications.push(row.id);
  return row;
}
async function post(data = {}) {
  const row = await db.post.create({
    data: {
      kind: "BLOG",
      slug: `deletion-${randomUUID()}`,
      title: "Local deletion fixture",
      body: "Local",
      ...data,
    },
  });
  ids.posts.push(row.id);
  return row;
}
const deletePublication = (row, identity = actor) =>
  applyPublicationChange(identity, { action: "delete", ...row });

// Hold the FK writer until the actual DELETE is waiting: the old count-then-delete
// implementation would silently SetNull/cascade this committed reference.
async function insertDuringDelete(table, sql, values, remove) {
  const writer = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await writer.connect();
  let outcome;
  try {
    await writer.query("BEGIN");
    await writer.query(sql, values);
    outcome = remove().then(
      (value) => ({ value }),
      (error) => ({ error }),
    );
    const deadline = Date.now() + 3000;
    let waiting = false;
    while (Date.now() < deadline) {
      const [state] =
        await db.$queryRaw`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${`%DELETE%${table}%`}) AS waiting`;
      if (state.waiting) {
        waiting = true;
        break;
      }
      await setTimeout(10);
    }
    assert.ok(waiting, `${table}: DELETE must reach the FK lock before releasing the writer`);
    await writer.query("COMMIT");
    const result = await outcome;
    assert.equal(
      result.error?.code,
      "CONFLICT",
      "racing reference must abort deletion without detaching it",
    );
  } finally {
    await writer.query("ROLLBACK");
    await writer.end();
    await outcome;
  }
}

test("all five publication types delete only never-published drafts, with admin, version and audit guards", async (t) => {
  for (const type of [
    "JOURNAL_ARTICLE",
    "CONFERENCE_PAPER",
    "RESEARCH",
    "RESEARCH_UPDATE",
    "PROJECT",
  ])
    await t.test(type, async () => {
      const row = await publication(type);
      for (const identity of [null, { ...actor, roles: ["member"] }, { ...actor, member: null }]) {
        await assert.rejects(
          readPublicationDeletion(identity, { id: row.id }),
          rejected("FORBIDDEN"),
        );
        await assert.rejects(deletePublication(row, identity), rejected("FORBIDDEN"));
      }
      await assert.rejects(
        deletePublication(row, { state: "unavailable" }),
        rejected("UNAVAILABLE"),
      );
      await assert.rejects(deletePublication({ ...row, version: 2 }), rejected("CONFLICT"));
      const impact = await readPublicationDeletion(actor, { id: row.id });
      assert.equal(impact.canDelete, true);
      assert.equal(impact.counts.authors, 2);
      const outcomes = await Promise.allSettled([deletePublication(row), deletePublication(row)]);
      assert.equal(outcomes.filter((entry) => entry.status === "fulfilled").length, 1);
      assert.equal(outcomes.find((entry) => entry.status === "rejected").reason.code, "CONFLICT");
      assert.equal(await db.publication.findUnique({ where: { id: row.id } }), null);
      assert.equal(await db.publicationAuthor.count({ where: { publicationId: row.id } }), 0);
      assert.ok(await db.member.findUnique({ where: { id: actor.member.id } }));
      assert.equal(
        await db.contentAudit.count({
          where: { kind: "publication", contentId: row.id, action: "delete" },
        }),
        1,
      );
      const published = await publication(type);
      await applyPublicationChange(actor, { action: "publish", ...published });
      await assert.rejects(deletePublication({ ...published, version: 2 }), rejected("CONFLICT"));
      await applyPublicationChange(actor, { action: "unpublish", id: published.id, version: 2 });
      const preview = await readPublicationDeletion(actor, { id: published.id });
      assert.equal(preview.counts.publicationHistory, 2);
      assert.equal(preview.canDelete, false);
      await assert.rejects(deletePublication({ ...published, version: 3 }), rejected("CONFLICT"));
    });
});

test("publication references are displayed, rechecked after preview and preserved without cascade", async () => {
  const row = await publication();
  assert.equal((await readPublicationDeletion(actor, { id: row.id })).canDelete, true);
  const article = await post({ publications: { create: { publicationId: row.id } } });
  const impact = await readPublicationDeletion(actor, { id: row.id });
  assert.equal(impact.counts.referencingPosts, 1);
  assert.equal(impact.canDelete, false);
  await assert.rejects(deletePublication(row), rejected("CONFLICT"));
  assert.equal(
    await db.postPublication.count({ where: { postId: article.id, publicationId: row.id } }),
    1,
  );
  assert.ok(await db.post.findUnique({ where: { id: article.id } }));
  assert.equal(await db.publicationAuthor.count({ where: { publicationId: row.id } }), 2);
  assert.equal(await db.contentAudit.count({ where: { contentId: row.id, action: "delete" } }), 0);
});

test("ordinary links in posts, custom pages, publications and member bios block draft deletion", async () => {
  const row = await publication();
  const href = `/en/publications#publication-${row.id}`;
  await post({ body: `<p><a href="${href}">reference</a></p>` });
  const page = await db.customPage.create({
    data: { slug: `deletion-${randomUUID()}`, title: "Local link", body: href },
  });
  ids.pages.push(page.id);
  const other = await publication();
  await db.publication.update({ where: { id: other.id }, data: { bodyEn: `<p>${href}</p>` } });
  const member = await db.member.create({
    data: { displayName: "Reference fixture", bioHtmlEn: `<a href="${href}">work</a>` },
  });
  ids.members.push(member.id);
  const impact = await readPublicationDeletion(actor, { id: row.id });
  assert.equal(impact.counts.incoming, 4);
  assert.equal(impact.canDelete, false);
  await assert.rejects(deletePublication(row), rejected("CONFLICT"));
  assert.equal((await db.customPage.findUniqueOrThrow({ where: { id: page.id } })).body, href);
});

test("imported publication timestamp blocks deletion without needing an audit record", async () => {
  const row = await publication();
  await db.publication.update({ where: { id: row.id }, data: { publishedAt: new Date() } });
  const impact = await readPublicationDeletion(actor, { id: row.id });
  assert.equal(impact.canDelete, false);
  assert.equal(impact.counts.publishedTimestamp, 1);
  await assert.rejects(deletePublication(row), rejected("CONFLICT"));
});

test("a profile edit after publication deletion preview rejects its stale version", async () => {
  const row = await publication();
  const preview = await readPublicationDeletion(actor, { id: row.id });
  await db.publication.update({
    where: { id: row.id },
    data: { title: "Concurrent edit", version: { increment: 1 } },
  });
  await assert.rejects(
    deletePublication({ id: row.id, version: preview.version }),
    rejected("CONFLICT"),
  );
  assert.equal(
    (await db.publication.findUniqueOrThrow({ where: { id: row.id } })).title,
    "Concurrent edit",
  );
});

test("a PostPublication writer racing deletion cannot lose its reference", async () => {
  const row = await publication();
  const article = await post();
  await insertDuringDelete(
    "Publication",
    'INSERT INTO "PostPublication" ("postId", "publicationId") VALUES ($1, $2)',
    [article.id, row.id],
    () => deletePublication(row),
  );
  assert.equal(
    await db.postPublication.count({ where: { postId: article.id, publicationId: row.id } }),
    1,
  );
  assert.ok(await db.publication.findUnique({ where: { id: row.id } }));
});

test("category and series deletion keeps authorization and refuses in-use labels", async (t) => {
  for (const kind of ["category", "series"])
    await t.test(kind, async () => {
      const row = await applyTaxonomyChange(
        actor,
        kind === "category"
          ? {
              action: "create-category",
              slug: `deletion-${randomUUID()}`,
              nameZh: "Local fixture",
              nameEn: null,
            }
          : {
              action: "create-series",
              slug: `deletion-${randomUUID()}`,
              titleZh: "Local fixture",
              titleEn: null,
              descriptionZh: null,
              descriptionEn: null,
            },
      );
      ids[kind === "category" ? "categories" : "series"].push(row);
      const input = { action: `delete-${kind}`, id: row };
      await assert.rejects(
        applyTaxonomyChange({ ...actor, roles: ["member"] }, input),
        rejected("FORBIDDEN"),
      );
      const field = kind === "category" ? "categoryId" : "seriesId";
      const article = await post({ [field]: row });
      await assert.rejects(applyTaxonomyChange(actor, input), rejected("IN_USE"));
      assert.equal((await db.post.findUniqueOrThrow({ where: { id: article.id } }))[field], row);
      await db.post.update({ where: { id: article.id }, data: { [field]: null } });
      const outcomes = await Promise.allSettled(
        [1, 2].map(() => applyTaxonomyChange(actor, input)),
      );
      assert.equal(outcomes.filter((entry) => entry.status === "fulfilled").length, 1);
      assert.equal(outcomes.find((entry) => entry.status === "rejected").reason.code, "CONFLICT");
    });
});

test("category and series FK insertion cannot race deletion into silently clearing a post", async (t) => {
  for (const kind of ["category", "series"])
    await t.test(kind, async () => {
      const model = kind === "category" ? db.postCategory : db.postSeries;
      const data = {
        slug: `deletion-${randomUUID()}`,
        ...(kind === "category" ? { nameZh: "Local fixture" } : { titleZh: "Local fixture" }),
      };
      const row = await model.create({ data });
      ids[kind === "category" ? "categories" : "series"].push(row.id);
      const postId = randomUUID();
      ids.posts.push(postId);
      const field = kind === "category" ? "categoryId" : "seriesId";
      const sql = `INSERT INTO "Post" ("id", "kind", "slug", "title", "body", "updatedAt", "${field}") VALUES ($1, 'BLOG', $2, 'Local race', 'Local race', CURRENT_TIMESTAMP, $3)`;
      await insertDuringDelete(
        kind === "category" ? "PostCategory" : "PostSeries",
        sql,
        [postId, `deletion-${randomUUID()}`, row.id],
        () => applyTaxonomyChange(actor, { action: `delete-${kind}`, id: row.id }),
      );
      assert.equal((await db.post.findUniqueOrThrow({ where: { id: postId } }))[field], row.id);
      assert.ok(await model.findUnique({ where: { id: row.id } }));
    });
});
