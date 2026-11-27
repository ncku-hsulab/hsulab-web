import assert from "node:assert/strict";
import { test } from "node:test";
import { jsonLd } from "../src/features/site/lib/structured-data.ts";
import { scholarlyArticles } from "../src/features/publications/lib/structured-data.ts";

test("JSON-LD keeps user text as data without closing its script element", () => {
  const title = '</script><img src=x onerror="alert(1)">';
  const encoded = jsonLd({ "@type": "BlogPosting", headline: title });
  assert.ok(!encoded.includes("<"));
  assert.equal(JSON.parse(encoded).headline, title);
});

test("publication metadata uses public author links, verified DOI and article types only", () => {
  const paper = {
    id: "cpaper",
    slug: "2025-paper/1",
    type: "JOURNAL_ARTICLE",
    title: "</script>研究",
    year: 2025,
    summary: null,
    doi: "10.1234/test",
    doiVerified: false,
    authors: [
      { name: "Listed author", memberId: "cmember", memberSlug: "member/1" },
      { name: "Hidden author", memberId: null, memberSlug: null },
    ],
  };
  const graph = scholarlyArticles(
    [paper, { ...paper, type: "PROJECT" }],
    "https://hsulab.net",
    "en",
  );
  assert.equal(graph["@graph"].length, 1);
  const article = graph["@graph"][0];
  assert.equal(article["@type"], "ScholarlyArticle");
  assert.equal(article.url, "https://hsulab.net/en/publications/2025-paper%2F1");
  assert.equal(article.datePublished, "2025");
  assert.equal(article.author[0].url, "https://hsulab.net/en/members/member%2F1");
  assert.ok(!("url" in article.author[1]));
  assert.ok(!("sameAs" in article));
  assert.ok(!jsonLd(graph).includes("<"));
  assert.equal(JSON.parse(jsonLd(graph))["@graph"][0].headline, paper.title);
  assert.equal(
    scholarlyArticles([{ ...paper, doiVerified: true }], "https://hsulab.net", "zh")["@graph"][0]
      .sameAs,
    "https://doi.org/10.1234%2Ftest",
  );
  assert.ok(
    !(
      "sameAs" in
      scholarlyArticles(
        [{ ...paper, doiVerified: true, doi: "javascript:alert(1)" }],
        "https://hsulab.net",
        "zh",
      )["@graph"][0]
    ),
  );
  assert.equal(scholarlyArticles([], "https://hsulab.net", "zh"), null);
});
