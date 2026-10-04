import assert from "node:assert/strict";
import { test } from "node:test";
import { apaAuthors, apaName, tex } from "../src/lib/citation.ts";
import { postApa, postBibtex } from "../src/features/content/lib/citation.ts";
import { paperApa, paperBibtex } from "../src/features/publications/lib/citation.ts";

test("APA names invert plain Latin names and keep others as written", () => {
  assert.equal(apaName("Chao-Hsiung Hsu"), "Hsu, C.-H.");
  assert.equal(apaName("Mark W. Burke"), "Burke, M. W.");
  assert.equal(apaName("許超雄"), "許超雄");
  assert.equal(apaAuthors(["Ann Lee", "Bo Chen"]), "Lee, A., & Chen, B.");
  const many = Array.from({ length: 22 }, (_, index) => `Ann Q${"abcdefghijklmnopqrstuv"[index]}`);
  assert.match(apaAuthors(many), /Qs, A\., \. \. \. Qv, A\.$/);
});

test("post citations follow the post language and escape LaTeX specials", () => {
  const post = {
    id: "post_1",
    title: "50% {faster} & cheaper",
    locale: "en",
    authors: [{ name: "Ann Lee" }],
    publishedAt: "2026-09-27T00:00:00.000Z",
    url: "https://example.test/en/blogs/a",
  };
  assert.equal(
    postApa(post),
    "Lee, A. (2026, September 27). 50% {faster} & cheaper. HsuLab. https://example.test/en/blogs/a",
  );
  assert.equal(
    postApa({ ...post, locale: "zh", authors: [{ name: "王小明" }, { name: "Ann Lee" }] }),
    "王小明、Ann Lee（2026年9月27日）。50% {faster} & cheaper。HsuLab。https://example.test/en/blogs/a",
  );
  const bib = postBibtex(post);
  assert.ok(bib.startsWith("@online{hsulab-post1,"));
  assert.ok(bib.includes("title = {{50\\% \\{faster\\} \\& cheaper}}"));
  assert.equal(tex("a\\b"), "a\\textbackslash{}b");
});

test("paper citations use the venue role of their type and only a given DOI", () => {
  const paper = {
    id: "p1",
    type: "CONFERENCE_PAPER",
    title: "StainAI",
    year: 2025,
    venue: "MICCAI",
    authors: [{ name: "Ann Lee" }],
    doi: null,
  };
  assert.equal(paperApa(paper), "Lee, A. (2025). StainAI. In MICCAI.");
  assert.ok(paperBibtex(paper).includes("booktitle = {MICCAI}"));
  assert.ok(!paperBibtex(paper).includes("doi"));
  const article = { ...paper, type: "JOURNAL_ARTICLE", doi: "10.1234/x" };
  assert.ok(paperApa(article).endsWith("MICCAI. https://doi.org/10.1234/x"));
  assert.ok(paperBibtex(article).startsWith("@article{hsulab-p1,"));
});
