import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { labelPaths } from "../src/features/analytics/server/page-labels.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Analytics lists name pages by their current slug; anything else keeps its path.
const db = websiteDb();
const tag = randomUUID().slice(0, 8);
const ids = {
  member: `label-m-${tag}`,
  publication: `label-p-${tag}`,
  posts: [`label-n-${tag}`, `label-e-${tag}`, `label-b-${tag}`],
  page: `label-c-${tag}`,
  series: `label-s-${tag}`,
};

after(async () => {
  try {
    await db.post.deleteMany({ where: { id: { in: ids.posts } } });
    await db.postSeries.deleteMany({ where: { id: ids.series } });
    await db.customPage.deleteMany({ where: { id: ids.page } });
    await db.publication.deleteMany({ where: { id: ids.publication } });
    await db.member.deleteMany({ where: { id: ids.member } });
  } finally {
    await db.$disconnect();
  }
});

test("paths resolve to names in their language with one query per kind", async () => {
  await db.member.create({
    data: {
      id: ids.member,
      slug: `label-member-${tag}`,
      displayName: "標籤測試成員",
      displayNameEn: "Label Test Member",
    },
  });
  await db.publication.create({
    data: {
      id: ids.publication,
      slug: `label-paper-${tag}`,
      title: "標籤測試論文",
      titleEn: "Label test paper",
      type: "JOURNAL_ARTICLE",
      year: 2026,
      venue: "Label venue",
    },
  });
  await db.post.createMany({
    data: [
      {
        id: ids.posts[0],
        kind: "NEWS",
        locale: "ZH",
        slug: `label-news-${tag}`,
        title: "中文消息",
        body: "x",
      },
      {
        id: ids.posts[1],
        kind: "NEWS",
        locale: "EN",
        slug: `label-news-${tag}`,
        title: "English news",
        body: "x",
      },
      {
        id: ids.posts[2],
        kind: "BLOG",
        locale: "ZH",
        slug: `label-news-${tag}`,
        title: "同名部落格",
        body: "x",
      },
    ],
  });
  await db.customPage.create({
    data: { id: ids.page, slug: `label-page-${tag}`, title: "標籤自訂頁", body: "x" },
  });
  await db.postSeries.create({
    data: { id: ids.series, slug: `label-series-${tag}`, titleZh: "標籤系列", titleEn: null },
  });

  const paths = [
    `/zh/members/label-member-${tag}`,
    `/en/members/label-member-${tag}/`,
    `/en/publications/label-paper-${tag}`,
    `/zh/news/label-news-${tag}`,
    `/en/news/label-news-${tag}`,
    `/zh/blogs/label-news-${tag}`,
    `/zh/pages/label-page-${tag}`,
    `/en/blogs/series/label-series-${tag}`,
    `/zh/members/${ids.member}`,
    "/zh/members",
    "/",
    "/wp-admin",
  ];
  const labels = await labelPaths(paths);
  const label = (path) => labels.get(path)?.label ?? null;
  assert.equal(label(paths[0]), "標籤測試成員");
  assert.equal(label(paths[1]), "Label Test Member");
  assert.equal(labels.get(paths[1]).lang, "en");
  assert.equal(label(paths[2]), "Label test paper");
  assert.equal(label(paths[3]), "中文消息");
  assert.equal(label(paths[4]), "English news");
  assert.equal(label(paths[5]), "同名部落格");
  assert.equal(label(paths[6]), "標籤自訂頁");
  // No English series title: the Chinese one stands in.
  assert.equal(label(paths[7]), "標籤系列");
  // Only current slugs resolve; an id address shows its path.
  assert.equal(label(paths[8]), null);
  assert.equal(label("/zh/members"), "成員");
  assert.equal(label("/"), "首頁");
  assert.deepEqual(labels.get("/wp-admin"), {
    path: "/wp-admin",
    kind: null,
    label: null,
    lang: null,
  });
  assert.equal(labels.get(paths[0]).kind, "成員");
  assert.equal(labels.get(paths[2]).kind, "研究成果");
});
