import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultPublicationFilters,
  filtersFromSearch,
  parsePublicationSearch,
  publicationAfter,
  publicationOrderBy,
  publicationSorts,
  searchFromFilters,
} from "../src/features/publications/lib/publication-list-params.ts";

test("the plain list has a plain address", () => {
  assert.deepEqual(parsePublicationSearch({}), {});
  assert.deepEqual(filtersFromSearch({}), defaultPublicationFilters);
  assert.deepEqual(searchFromFilters(defaultPublicationFilters), {});
  // Defaults written out are dropped rather than kept.
  assert.deepEqual(parsePublicationSearch({ sort: "year-desc", q: "   " }), {});
});

test("search, sort and filters round-trip through the URL", () => {
  const filters = {
    query: "Wang",
    status: "PUBLISHED",
    type: "JOURNAL_ARTICLE",
    showcase: "no",
    mine: false,
    sort: "title",
  };
  const search = searchFromFilters(filters);
  assert.deepEqual(search, {
    q: "Wang",
    sort: "title",
    type: "JOURNAL_ARTICLE",
    status: "PUBLISHED",
    showcase: "no",
    scope: "all",
  });
  assert.deepEqual(filtersFromSearch(parsePublicationSearch(search)), filters);
  for (const sort of publicationSorts)
    assert.equal(filtersFromSearch(parsePublicationSearch({ sort })).sort, sort);
});

test("untrusted params are trimmed, bounded or dropped", () => {
  assert.deepEqual(
    parsePublicationSearch({
      q: `  ${"x".repeat(150)}  `,
      sort: "price",
      type: "BOOK",
      status: "ARCHIVED",
      showcase: "maybe",
      scope: "mine",
      edit: "../etc",
      section: "authors",
    }),
    { q: "x".repeat(100) },
  );
  assert.deepEqual(parsePublicationSearch({ q: 42, sort: ["title"], type: { a: 1 } }), {});
  assert.deepEqual(parsePublicationSearch({ edit: "abcdefgh12", section: "authors" }), {
    edit: "abcdefgh12",
    section: "authors",
  });
  // A section without an output to open means nothing.
  assert.deepEqual(parsePublicationSearch({ section: "authors" }), {});
  assert.deepEqual(parsePublicationSearch({ edit: "abcdefgh12", section: "history" }), {
    edit: "abcdefgh12",
  });
});

test("every sort ends on the id, so pages never repeat or skip rows", () => {
  assert.deepEqual(publicationOrderBy("year-desc"), [
    { year: "desc" },
    { updatedAt: "desc" },
    { id: "desc" },
  ]);
  assert.deepEqual(publicationOrderBy("year-asc"), [
    { year: "asc" },
    { updatedAt: "desc" },
    { id: "desc" },
  ]);
  assert.deepEqual(publicationOrderBy("updated"), [{ updatedAt: "desc" }, { id: "desc" }]);
  assert.deepEqual(publicationOrderBy("title"), [{ title: "asc" }, { id: "asc" }]);
});

test("the cursor continues after the last row in the sort's own order", () => {
  const cursor = {
    id: "row-0000025",
    updatedAt: "2026-01-02T03:04:05.000Z",
    year: 2024,
    title: "Gait",
  };
  const at = new Date(cursor.updatedAt);
  assert.deepEqual(publicationAfter("year-desc", cursor), {
    OR: [
      { year: { lt: 2024 } },
      { year: 2024, updatedAt: { lt: at } },
      { year: 2024, updatedAt: at, id: { lt: "row-0000025" } },
    ],
  });
  assert.deepEqual(publicationAfter("year-asc", cursor).OR[0], { year: { gt: 2024 } });
  assert.deepEqual(publicationAfter("title", cursor), {
    OR: [{ title: { gt: "Gait" } }, { title: "Gait", id: { gt: "row-0000025" } }],
  });
  assert.deepEqual(publicationAfter("updated", cursor), {
    OR: [{ updatedAt: { lt: at } }, { updatedAt: at, id: { lt: "row-0000025" } }],
  });
});
