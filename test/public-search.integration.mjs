import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { searchPublicContent } from "../src/features/search/server/public-search.functions.ts";
import { websiteDb } from "../src/server/db.server.ts";

const db = websiteDb();
const token = randomUUID().replaceAll("-", "");
const newsIds = Array.from({ length: 25 }, () => randomUUID());
const blogId = randomUUID();
const paperId = randomUUID();
const pageIds = [randomUUID(), randomUUID()];

after(async () => {
  try {
    await db.post.deleteMany({ where: { id: { in: newsIds } } });
    await db.post.deleteMany({ where: { id: blogId } });
    await db.publication.deleteMany({ where: { id: paperId } });
    await db.customPage.deleteMany({ where: { id: { in: pageIds } } });
  } finally {
    await db.$disconnect();
  }
});

test("public search excludes drafts, pages safely, and treats wildcard characters literally", async () => {
  await db.post.createMany({
    data: newsIds.map((id, index) => ({
      id,
      kind: "NEWS",
      slug: `search-${token}-${index}`,
      title: index === 0 ? `%${token}` : index === 1 ? `_${token}` : `${token} ${index}`,
      body: index === 2 ? `body-only-${token}` : "Search test",
      status: index === 24 ? "DRAFT" : "PUBLISHED",
      publishedAt: index === 24 ? null : new Date(2026, 8, 26, 0, 0, index),
    })),
  });
  await db.post.create({
    data: {
      id: blogId,
      kind: "BLOG",
      slug: `search-${token}`,
      title: `${token} blog`,
      body: "Blog",
      status: "PUBLISHED",
      publishedAt: new Date(),
    },
  });
  await db.publication.create({
    data: {
      id: paperId,
      title: `${token} paper`,
      venue: "Test venue",
      year: 2026,
      type: "CONFERENCE_PAPER",
      status: "PUBLISHED",
      publishedAt: new Date(),
    },
  });
  await db.customPage.createMany({
    data: pageIds.map((id, index) => ({
      id,
      slug: `search-page-${token}-${index}`,
      title: `${token} page ${index}`,
      body: "Public page",
      status: index === 0 ? "PUBLISHED" : "DRAFT",
      publishedAt: index === 0 ? new Date() : null,
    })),
  });

  const all = await searchPublicContent({ q: token, type: "all", page: 1 });
  assert.equal(all.state, "ready");
  assert.equal(all.items.length, 8);
  assert.deepEqual(all.moreKinds, ["news"]);
  assert.ok(all.items.some((item) => item.id === blogId));
  assert.ok(all.items.some((item) => item.id === paperId));
  assert.ok(all.items.some((item) => item.id === pageIds[0]));
  assert.ok(!all.items.some((item) => item.id === pageIds[1]));
  assert.ok(!all.items.some((item) => item.id === newsIds[24]));

  const first = await searchPublicContent({ q: token, type: "news", page: 1 });
  const second = await searchPublicContent({ q: token, type: "news", page: 2 });
  assert.equal(first.items.length, 20);
  assert.equal(first.hasMore, true);
  assert.equal(second.items.length, 4);
  assert.equal(second.hasMore, false);
  assert.equal(new Set([...first.items, ...second.items].map((item) => item.id)).size, 24);

  const percent = await searchPublicContent({ q: `%${token}`, type: "news", page: 1 });
  const underscore = await searchPublicContent({ q: `_${token}`, type: "news", page: 1 });
  assert.deepEqual(
    percent.items.map((item) => item.id),
    [newsIds[0]],
  );
  assert.deepEqual(
    underscore.items.map((item) => item.id),
    [newsIds[1]],
  );
  const body = await searchPublicContent({ q: `body-only-${token}`, type: "news", page: 1 });
  assert.deepEqual(
    body.items.map((item) => item.id),
    [newsIds[2]],
  );

  await db.post.update({ where: { id: newsIds[0] }, data: { status: "DRAFT" } });
  assert.deepEqual(
    (await searchPublicContent({ q: `%${token}`, type: "news", page: 1 })).items,
    [],
  );
});

test("search paginates stories and opens the matching translation", async () => {
  const q = randomUUID();
  const fixtures = Array.from({ length: 21 }, (_, i) => ({
    slug: "bilingual-" + q + "-" + i,
    kind: "BLOG",
    status: "PUBLISHED",
    title: q + " " + i,
    body: "shared",
    publishedAt: new Date(2026, 0, i + 1),
  }));
  try {
    await db.post.createMany({
      data: fixtures.flatMap((post) => [
        { ...post, locale: "ZH" },
        { ...post, locale: "EN", title: "English " + post.title, body: "english-only-" + q },
      ]),
    });
    const search = (locale, page = 1, query = q) =>
      searchPublicContent({ locale, page, type: "blog", q: query });
    const first = await search("en");
    const second = await search("en", 2);
    assert.equal(first.items.length, 20);
    assert.equal(second.items.length, 1);
    assert.equal(new Set([...first.items, ...second.items].map((item) => item.href)).size, 21);
    assert.equal(first.items[0].href, "/en/blogs/" + fixtures[20].slug);
    assert.equal((await search("zh")).items[0].href, "/zh/blogs/" + fixtures[20].slug);
    assert.equal(
      (await search("zh", 1, "english-only-" + q)).items[0].href,
      "/en/blogs/" + fixtures[20].slug,
    );
  } finally {
    await db.post.deleteMany({ where: { slug: { in: fixtures.map((row) => row.slug) } } });
  }
});

test("post lists count all matching stories, page past 100 and only fall back for missing summaries", async () => {
  const { listPublicPosts } =
    await import("../src/features/content/server/public-posts.functions.ts");
  const q = randomUUID();
  const fixtures = Array.from({ length: 2001 }, (_, i) => ({
    slug: "paged-" + q + "-" + i,
    kind: "NEWS",
    status: "PUBLISHED",
    title: q + " " + i,
    body: "body " + i,
    publishedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
  }));
  try {
    await db.post.createMany({
      data: [...fixtures, { ...fixtures[2000], locale: "EN", summary: "Preferred summary" }],
    });
    const list = (page) => listPublicPosts({ kind: "news", locale: "en", q, page });
    const first = await list(1);
    assert.equal(first.total, 2001);
    assert.equal(first.items.length, 12);
    assert.equal(first.items[0].summary, "Preferred summary");
    assert.match(first.items[1].summary, /body 1999/);
    assert.equal((await list(101)).items[0].slug, fixtures[800].slug);
    const last = await list(167);
    assert.equal(last.items.length, 9);
    assert.equal(last.hasMore, false);
    const empty = await list(168);
    assert.equal(empty.items.length, 0);
    assert.equal(empty.total, 2001);
  } finally {
    await db.post.deleteMany({ where: { kind: "NEWS", slug: { startsWith: "paged-" + q + "-" } } });
  }
});
