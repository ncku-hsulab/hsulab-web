import assert from "node:assert/strict";
import test from "node:test";
import { previewAuthors, publicationGroups } from "../src/features/publications/lib/list-layout.ts";

test("year sections preserve cursor order and never reorder title or update sorts", () => {
  const rows = [{ year: 2026 }, { year: 2026 }, { year: 2025 }];
  assert.deepEqual(publicationGroups(rows, "year-desc"), [
    [2026, rows.slice(0, 2)],
    [2025, [rows[2]]],
  ]);
  assert.deepEqual(publicationGroups(rows, "title"), [[null, rows]]);
  assert.deepEqual(publicationGroups(rows, "updated"), [[null, rows]]);
});
test("a matching author stays visible without reordering the paper's byline", () => {
  const authors = ["A", "B", "C", "D", "E"].map((name) => ({ name }));
  assert.deepEqual(previewAuthors(authors, "e", 2), [authors[0], authors[4]]);
  assert.deepEqual(previewAuthors(authors, "", 4), authors.slice(0, 4));
  assert.equal(authors.length, 5);
});
