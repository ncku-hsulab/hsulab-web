import assert from "node:assert/strict";
import { test } from "node:test";
import { searchCrossrefPapers } from "../src/features/publications/server/crossref.server.ts";

test("title search returns distinct DOI candidates and leaves chapter classification to the editor", async (t) => {
  const title = "Vital-Net: Full-Scale Images";
  const chapter = {
    DOI: "10.1007/978-981-96-5884-8_5",
    type: "book-chapter",
    title: [title],
    "container-title": ["Springer Series", "Conference Proceedings"],
    "published-print": { "date-parts": [[2025]] },
    issued: { "date-parts": [[2024, 12, 28]] },
    author: [
      { given: "Devin", family: "Lautan" },
      { given: "Yi-Yu", family: "Hsu" },
    ],
  };
  const request = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.origin + url.pathname, "https://api.crossref.org/works");
    assert.equal(url.searchParams.get("query.bibliographic"), title);
    return Response.json({
      message: {
        items: [
          { ...chapter, type: "posted-content", DOI: "10.1234/preprint" },
          { invalid: true },
          chapter,
          chapter,
          {
            ...chapter,
            type: "proceedings-article",
            DOI: "10.1109/CONF.2025",
            volume: "12",
            issue: " 3 ",
            page: "45 - 50",
          },
          {
            ...chapter,
            type: "journal-article",
            DOI: "10.1093/db/bat076",
            "article-number": "bat076",
            volume: "<b>2013</b>",
          },
        ],
      },
    });
  });

  const result = await searchCrossrefPapers(title);
  assert.deepEqual(result[0], {
    doi: chapter.DOI,
    title,
    venue: "Conference Proceedings",
    year: 2025,
    type: null,
    authors: ["Devin Lautan", "Yi-Yu Hsu"],
    volume: null,
    issue: null,
    pages: null,
  });
  assert.equal(result.length, 3);
  assert.equal(result[1].doi, "10.1109/conf.2025");
  assert.equal(result[1].type, "CONFERENCE_PAPER");
  assert.deepEqual([result[1].volume, result[1].issue, result[1].pages], ["12", "3", "45–50"]);
  // An article number stands in for pages; a value the editor would refuse is left out.
  assert.deepEqual([result[2].volume, result[2].pages], [null, "Article bat076"]);
  await assert.rejects(searchCrossrefPapers(title), { code: "RATE_LIMIT" });
  assert.equal(request.mock.callCount(), 1);
});
