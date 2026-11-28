import assert from "node:assert/strict";
import { test } from "node:test";
import { apaAuthors, apaName, tex } from "../src/lib/citation.ts";
import { postApa, postBibtex } from "../src/features/content/lib/citation.ts";
import { paperApa, paperBibtex, paperSource } from "../src/features/publications/lib/citation.ts";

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

test("papers without a DOI cite their pages and official full text", () => {
  const paper = {
    id: "clef",
    type: "CONFERENCE_PAPER",
    title: "Species-Specific Multi-Stage Clustering for Animal Re-ID",
    year: 2026,
    venue: "CLEF 2026 Working Notes",
    authors: [{ name: "Bo-An Chen" }, { name: "Yi-Yu Hsu" }],
    doi: null,
    pages: "4455-4474",
    fullTextUrl: "https://ceur-ws.org/Vol-4283/paper327.pdf",
  };
  assert.equal(
    paperApa(paper),
    "Chen, B.-A., & Hsu, Y.-Y. (2026). Species-Specific Multi-Stage Clustering for Animal Re-ID. In CLEF 2026 Working Notes (pp. 4455–4474). https://ceur-ws.org/Vol-4283/paper327.pdf",
  );
  const bibtex = paperBibtex(paper);
  assert.ok(bibtex.includes("pages = {4455--4474}"));
  assert.ok(bibtex.includes("url = {https://ceur-ws.org/Vol-4283/paper327.pdf}"));
  // With a DOI the DOI is the link, not the PDF.
  assert.ok(!paperBibtex({ ...paper, doi: "10.1234/x" }).includes("url ="));
});

test("volume, issue and pages follow APA, BibTeX and the source line", () => {
  const article = {
    id: "jfma",
    type: "JOURNAL_ARTICLE",
    title: "AI as a clinical capability enhancer",
    year: 2026,
    venue: "Journal of the Formosan Medical Association",
    authors: [{ name: "Ann Lee" }],
    doi: null,
    volume: "65",
    issue: "5",
    pages: "897-899",
  };
  assert.equal(
    paperApa(article),
    "Lee, A. (2026). AI as a clinical capability enhancer. Journal of the Formosan Medical Association, 65(5), 897–899.",
  );
  const bibtex = paperBibtex(article);
  assert.ok(bibtex.includes("volume = {65}"));
  assert.ok(bibtex.includes("number = {5}"));
  assert.ok(bibtex.includes("pages = {897--899}"));
  assert.equal(
    paperSource(article),
    "Journal of the Formosan Medical Association, Vol. 65, No. 5, pp. 897–899",
  );

  const numbered = {
    ...article,
    venue: "Database",
    issue: null,
    volume: "2013",
    pages: "Article bat076",
  };
  assert.ok(paperApa(numbered).endsWith("Database, 2013, Article bat076."));
  assert.ok(paperBibtex(numbered).includes("pages = {bat076}"));
  assert.ok(!paperBibtex(numbered).includes("number ="));
  assert.equal(paperSource(numbered), "Database, Vol. 2013, Article bat076");

  const issueOnly = { ...article, volume: null, issue: "207", pages: "64–77" };
  assert.ok(paperApa(issueOnly).endsWith("Association, (207), 64–77."));
  assert.equal(paperSource({ ...article, volume: null, issue: null, pages: null }), article.venue);

  const proceedings = {
    ...article,
    type: "CONFERENCE_PAPER",
    venue: "LNCS",
    issue: "3",
    volume: "2",
  };
  assert.ok(paperApa(proceedings).endsWith("In LNCS (Vol. 2, pp. 897–899)."));
  assert.ok(paperBibtex(proceedings).includes("number = {3}"));
});
