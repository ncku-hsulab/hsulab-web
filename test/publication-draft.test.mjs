import assert from "node:assert/strict";
import { test } from "node:test";
import {
  publicationPreview,
  savedTarget,
} from "../src/features/publications/lib/publication-draft.ts";

test("save-and-publish cannot adopt a subsequent editor's version", () => {
  const receipt = { id: "output", version: 2 };
  assert.equal(savedTarget(receipt, { ...receipt, version: 3 }), null);
  assert.equal(savedTarget(receipt, { ...receipt, id: "other" }), null);
  assert.equal(savedTarget(receipt, { ...receipt, title: "fresh read" }), receipt);
});

test("preview chooses the edited language with per-field publication fallbacks", () => {
  const original = { title: "標題", summary: "摘要", progress: "進度", body: "<p>正文</p>" };
  const fields = {
    ...original,
    english: { titleEn: " Title ", summaryEn: "  ", progressEn: "Done", bodyEn: "<p>Body</p>" },
  };
  assert.deepEqual(publicationPreview("zh", fields), original);
  assert.deepEqual(publicationPreview("en", fields), {
    title: "Title",
    summary: "摘要",
    progress: "Done",
    body: "<p>Body</p>",
  });
  fields.english.bodyEn = "<p></p>";
  assert.equal(publicationPreview("en", fields).body, original.body);
});
