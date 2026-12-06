import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeEdit } from "../src/features/content/server/content-revisions.server.ts";
import {
  contentChangeSchema,
  contentEditSchema,
} from "../src/features/content/lib/content-admin-schema.ts";
import { operations } from "../src/features/api/lib/contract.ts";

const post = {
  slug: "post",
  title: "Post",
  body: "<p>Body</p>",
  bodyFormat: "RICH_HTML",
  locale: "zh",
  summary: "Summary",
  categoryId: "category-1",
  seriesId: "series-1",
  seriesPosition: 2,
  tags: ["one"],
  authors: [{ memberId: "member-1", externalName: null }],
  publicationIds: ["output-1"],
};

test("a revision keeps the fields an edit leaves out, as a draft update does", () => {
  const merged = mergeEdit("blog", post, {
    slug: "post-new",
    title: "New",
    body: "<p>New</p>",
    bodyFormat: "RICH_HTML",
    tags: ["two", "Two", "three"],
  });
  assert.deepEqual(merged, {
    ...post,
    slug: "post-new",
    title: "New",
    body: "<p>New</p>",
    tags: ["two", "three"],
  });
  assert.ok(contentEditSchema.safeParse(merged).success, "stored revisions read back");
});

test("a revision normalises like a stored post or page", () => {
  const cleared = mergeEdit("news", post, {
    ...post,
    summary: "",
    seriesId: null,
    publicationIds: ["output-1", "output-1"],
  });
  assert.equal(cleared.summary, null);
  assert.equal(cleared.seriesPosition, null, "no position outside a series");
  assert.deepEqual(cleared.publicationIds, ["output-1"]);

  const page = mergeEdit(
    "page",
    {
      slug: "about",
      title: "About",
      body: "<p>x</p>",
      bodyFormat: "RICH_HTML",
      visibility: "PUBLIC",
      navigationLabel: "About",
      menuPlacement: "MAIN",
      menuPosition: 3,
    },
    {
      slug: "about",
      title: "About us",
      body: "<p>y</p>",
      bodyFormat: "RICH_HTML",
      navigationLabel: "",
      // Post fields never reach a page.
      tags: ["ignored"],
    },
  );
  assert.deepEqual(page, {
    slug: "about",
    title: "About us",
    body: "<p>y</p>",
    bodyFormat: "RICH_HTML",
    visibility: "PUBLIC",
    navigationLabel: null,
    menuPlacement: "MAIN",
    menuPosition: 3,
  });
});

test("publish-update and discard take only the item and its version", () => {
  const target = { kind: "blog", id: "c123456789012345678901234", version: 4 };
  for (const action of ["publish-update", "discard"]) {
    assert.ok(contentChangeSchema.safeParse({ action, ...target }).success);
    assert.ok(!contentChangeSchema.safeParse({ action, ...target, title: "x" }).success);
    assert.ok(!contentChangeSchema.safeParse({ action, ...target, version: 0 }).success);
  }
});

test("the API offers publish-update and discard next to publish and unpublish", () => {
  assert.equal(operations.publishContentUpdate.path, "/content/{kind}/{id}/publish-update");
  assert.equal(operations.discardContentChanges.path, "/content/{kind}/{id}/discard");
  for (const id of ["publishContentUpdate", "discardContentChanges"]) {
    assert.equal(operations[id].method, "post");
    assert.equal(operations[id].quota, "write");
    assert.ok(operations[id].body.safeParse({ version: 3 }).success);
    assert.ok(!operations[id].body.safeParse({ version: 3, kind: "blog" }).success);
  }
});
