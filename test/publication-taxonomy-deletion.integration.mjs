import { testDbPort } from "./local-db.mjs";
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
assert.equal(url.port, testDbPort);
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

// Hold the FK writer until deletion waits on its target row or DELETE;
// the preview must be captured before this unreviewed association is inserted.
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
        await db.$queryRaw`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND (query LIKE ${`%DELETE%${table}%`} OR query LIKE ${`%${table}%FOR UPDATE%`})) AS waiting`;
      if (state.waiting) {
        waiting = true;
        break;
      }
      await setTimeout(10);
    }
    assert.ok(waiting, `${table}: deletion must reach the FK lock before releasing the writer`);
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

test("all five publication types delete drafts, published and formerly published records after confirmation", async (t) => {
  for (const type of [
    "JOURNAL_ARTICLE",
    "CONFERENCE_PAPER",
    "RESEARCH",
    "RESEARCH_UPDATE",
    "PROJECT",
  ])
    await t.test(type, async () => {
      const row = await publication(type);
      const impact = await readPublicationDeletion(actor, { id: row.id });
      assert.equal(impact.counts.authors, 2);
      assert.match(impact.impactKey, /^[a-f0-9]{64}$/);
      const confirmed = { ...row, impactKey: impact.impactKey };
      for (const identity of [null, { ...actor, roles: [] }, { ...actor, member: null }]) {
        await assert.rejects(
          readPublicationDeletion(identity, { id: row.id }),
          rejected(identity ? "FORBIDDEN" : "SIGNED_OUT"),
        );
        await assert.rejects(
          deletePublication(confirmed, identity),
          rejected(identity ? "FORBIDDEN" : "SIGNED_OUT"),
        );
      }
      await assert.rejects(
        deletePublication(confirmed, { state: "unavailable" }),
        rejected("UNAVAILABLE"),
      );
      await assert.rejects(deletePublication(row), rejected("INVALID"));
      await assert.rejects(
        deletePublication({ ...confirmed, impactKey: "bad" }),
        rejected("INVALID"),
      );
      await assert.rejects(
        deletePublication({ ...confirmed, impactKey: "0".repeat(64) }),
        rejected("CONFLICT"),
      );
      await assert.rejects(deletePublication({ ...confirmed, version: 2 }), rejected("CONFLICT"));
      const outcomes = await Promise.allSettled([
        deletePublication(confirmed),
        deletePublication(confirmed),
      ]);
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
      for (const unpublish of [false, true]) {
        const published = await publication(type);
        await applyPublicationChange(actor, { action: "publish", ...published });
        if (unpublish)
          await applyPublicationChange(actor, {
            action: "unpublish",
            id: published.id,
            version: 2,
          });
        const preview = await readPublicationDeletion(actor, { id: published.id });
        assert.equal(preview.counts.publicationHistory, unpublish ? 2 : 1);
        assert.equal(preview.counts.publishedState, unpublish ? 0 : 1);
        const history = await db.contentAudit.findMany({ where: { contentId: published.id } });
        await deletePublication({
          id: published.id,
          version: preview.version,
          impactKey: preview.impactKey,
        });
        assert.equal(await db.publication.findUnique({ where: { id: published.id } }), null);
        for (const entry of history)
          assert.deepEqual(await db.contentAudit.findUnique({ where: { id: entry.id } }), entry);
      }
    });
});

test("new publication associations reject an old preview; confirmed deletion cascades only selected joins", async () => {
  const row = await publication();
  const other = await publication();
  const before = await readPublicationDeletion(actor, { id: row.id });
  const article = await post({
    publications: { create: [{ publicationId: row.id }, { publicationId: other.id }] },
  });
  const originalArticle = await db.post.findUniqueOrThrow({ where: { id: article.id } });
  const impact = await readPublicationDeletion(actor, { id: row.id });
  assert.equal(impact.version, before.version);
  assert.equal(impact.counts.referencingPosts, 1);
  assert.notEqual(impact.impactKey, before.impactKey);
  await assert.rejects(
    deletePublication({ ...row, impactKey: before.impactKey }),
    rejected("CONFLICT"),
  );
  assert.equal(
    await db.postPublication.count({ where: { postId: article.id, publicationId: row.id } }),
    1,
  );
  await deletePublication({ ...row, impactKey: impact.impactKey });
  assert.equal(await db.postPublication.count({ where: { publicationId: row.id } }), 0);
  assert.equal(await db.publicationAuthor.count({ where: { publicationId: row.id } }), 0);
  assert.equal(
    await db.postPublication.count({ where: { postId: article.id, publicationId: other.id } }),
    1,
  );
  assert.deepEqual(await db.post.findUniqueOrThrow({ where: { id: article.id } }), originalArticle);
  assert.ok(await db.publication.findUnique({ where: { id: other.id } }));
  assert.equal(await db.contentAudit.count({ where: { contentId: row.id, action: "delete" } }), 1);
});

test("confirmed publication deletion retains ordinary links in posts, pages, other publications and bios", async () => {
  const row = await publication();
  const href = `/en/publications#publication-${row.id}`;
  const article = await post({ body: `<p><a href="${href}">reference</a></p>` });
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
  const originalArticle = await db.post.findUniqueOrThrow({ where: { id: article.id } });
  const originalOther = await db.publication.findUniqueOrThrow({ where: { id: other.id } });
  const impact = await readPublicationDeletion(actor, { id: row.id });
  assert.equal(impact.counts.incoming, 4);
  await deletePublication({ ...row, impactKey: impact.impactKey });
  assert.deepEqual(await db.post.findUniqueOrThrow({ where: { id: article.id } }), originalArticle);
  assert.deepEqual(
    await db.publication.findUniqueOrThrow({ where: { id: other.id } }),
    originalOther,
  );
  assert.deepEqual(await db.customPage.findUniqueOrThrow({ where: { id: page.id } }), page);
  assert.deepEqual(await db.member.findUniqueOrThrow({ where: { id: member.id } }), member);
});

test("imported published timestamp changes the impact key but no longer blocks confirmed deletion", async () => {
  const row = await publication();
  const before = await readPublicationDeletion(actor, { id: row.id });
  await db.publication.update({ where: { id: row.id }, data: { publishedAt: new Date() } });
  const impact = await readPublicationDeletion(actor, { id: row.id });
  assert.equal(impact.version, before.version);
  assert.equal(impact.counts.publishedTimestamp, 1);
  await assert.rejects(
    deletePublication({ ...row, impactKey: before.impactKey }),
    rejected("CONFLICT"),
  );
  await deletePublication({ ...row, impactKey: impact.impactKey });
  assert.equal(await db.publication.findUnique({ where: { id: row.id } }), null);
});

test("a profile edit after publication deletion preview rejects its stale version", async () => {
  const row = await publication();
  const preview = await readPublicationDeletion(actor, { id: row.id });
  await db.publication.update({
    where: { id: row.id },
    data: { title: "Concurrent edit", version: { increment: 1 } },
  });
  await assert.rejects(
    deletePublication({ id: row.id, version: preview.version, impactKey: preview.impactKey }),
    rejected("CONFLICT"),
  );
  assert.equal(
    (await db.publication.findUniqueOrThrow({ where: { id: row.id } })).title,
    "Concurrent edit",
  );
});

test("ordinary references added after publication preview require a new confirmation", async () => {
  const row = await publication();
  const preview = await readPublicationDeletion(actor, { id: row.id });
  const article = await post({ body: `A late link #publication-${row.id}` });
  await assert.rejects(
    deletePublication({ ...row, impactKey: preview.impactKey }),
    rejected("CONFLICT"),
  );
  assert.ok(await db.publication.findUnique({ where: { id: row.id } }));
  assert.equal(
    (await db.post.findUniqueOrThrow({ where: { id: article.id } })).body,
    `A late link #publication-${row.id}`,
  );
});

test("a PostPublication writer after preview cannot lose its unreviewed reference", async () => {
  const row = await publication();
  const article = await post();
  const preview = await readPublicationDeletion(actor, { id: row.id });
  await insertDuringDelete(
    "Publication",
    'INSERT INTO "PostPublication" ("postId", "publicationId") VALUES ($1, $2)',
    [article.id, row.id],
    () => deletePublication({ ...row, impactKey: preview.impactKey }),
  );
  assert.equal(
    await db.postPublication.count({ where: { postId: article.id, publicationId: row.id } }),
    1,
  );
  assert.ok(await db.publication.findUnique({ where: { id: row.id } }));
});

test("category and series deletion keeps authorization and detaches the reviewed posts", async (t) => {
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
      const field = kind === "category" ? "categoryId" : "seriesId";
      const model = kind === "category" ? db.postCategory : db.postSeries;
      const input = { action: `delete-${kind}`, id: row, expectedPosts: 2 };
      await assert.rejects(
        applyTaxonomyChange({ ...actor, roles: ["member"] }, input),
        rejected("FORBIDDEN"),
      );
      const first = await post({
        [field]: row,
        ...(kind === "series" ? { seriesPosition: 1 } : {}),
      });
      // A count other than the one reviewed is a conflict and changes nothing.
      await assert.rejects(applyTaxonomyChange(actor, input), rejected("CONFLICT"));
      assert.equal((await db.post.findUniqueOrThrow({ where: { id: first.id } }))[field], row);
      const second = await post({ [field]: row });
      const before = await db.contentAudit.count({ where: { contentId: row } });
      assert.equal(await applyTaxonomyChange(actor, input), row);
      assert.equal(await model.findUnique({ where: { id: row } }), null);
      for (const { id } of [first, second]) {
        const detached = await db.post.findUniqueOrThrow({ where: { id } });
        assert.equal(detached[field], null);
        if (kind === "series") assert.equal(detached.seriesPosition, null);
      }
      const audit = await db.contentAudit.findMany({ where: { contentId: row } });
      assert.equal(audit.length, before + 1);
      assert.deepEqual(
        { kind: audit.at(-1).kind, action: audit.at(-1).action },
        { kind, action: "delete" },
      );
      await assert.rejects(applyTaxonomyChange(actor, input), rejected("CONFLICT"));
    });
});

test("two deletions of the same unused label: one succeeds, the other is a conflict", async (t) => {
  for (const kind of ["category", "series"])
    await t.test(kind, async () => {
      const model = kind === "category" ? db.postCategory : db.postSeries;
      const row = await model.create({
        data: {
          slug: `deletion-${randomUUID()}`,
          ...(kind === "category" ? { nameZh: "Local fixture" } : { titleZh: "Local fixture" }),
        },
      });
      ids[kind === "category" ? "categories" : "series"].push(row.id);
      const input = { action: `delete-${kind}`, id: row.id, expectedPosts: 0 };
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
        () =>
          applyTaxonomyChange(actor, { action: `delete-${kind}`, id: row.id, expectedPosts: 0 }),
      );
      assert.equal((await db.post.findUniqueOrThrow({ where: { id: postId } }))[field], row.id);
      assert.ok(await model.findUnique({ where: { id: row.id } }));
    });
});
