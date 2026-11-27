import assert from "node:assert/strict";
import { test } from "node:test";
import {
  memberSlugBase,
  publicationSlugBase,
  slugProblem,
  slugWords,
  uniqueSlug,
} from "../src/lib/public-slug.ts";
import { ID_PATTERN } from "../src/lib/ids.ts";
import { newId } from "../src/server/ids.server.ts";

const id = "cmwxe4w6j0001082k7lgljfru";

test("member slugs come from the English name, folded to ASCII", () => {
  assert.equal(memberSlugBase("Bo-An Chen", id), "bo-an-chen");
  assert.equal(memberSlugBase("Yi-Yu Alan Hsu", id), "yi-yu-alan-hsu");
  assert.equal(memberSlugBase("  José  Müller-Łopez ", id), "jose-muller-opez");
  // No Latin letters (a Chinese-only name) or a reserved word: a safe id-based value.
  assert.equal(memberSlugBase("林世璿", id), "member-7lgljfru");
  assert.equal(memberSlugBase(null, id), "member-7lgljfru");
  assert.equal(memberSlugBase("Admin", id), "member-7lgljfru");
  const long = memberSlugBase("word ".repeat(30), id);
  assert.ok(long.length <= 60 && !long.endsWith("-"));
});

test("publication slugs are the year and six meaningful title words", () => {
  assert.equal(
    publicationSlugBase(
      {
        year: 2026,
        title:
          "Frozen-Detector Cluster-Level Late Fusion for Positive-Unlabeled Marine Object Detection",
      },
      id,
    ),
    "2026-frozen-detector-cluster-level-late-fusion",
  );
  assert.equal(
    publicationSlugBase(
      {
        year: 2019,
        title:
          "Using deep learning to identify translational research in genomic medicine beyond bench to bedside",
      },
      id,
    ),
    "2019-deep-learning-identify-translational-research-genomic",
  );
  // The English title wins over the original.
  assert.equal(
    publicationSlugBase({ year: 2025, title: "籃球教學", titleEn: "Basketball Teaching" }, id),
    "2025-basketball-teaching",
  );
  assert.equal(publicationSlugBase({ year: 2025, title: "應用顯示科技" }, id), "2025-7lgljfru");
  // Only stopwords: they are kept rather than dropping everything.
  assert.equal(publicationSlugBase({ year: 2020, title: "Of the" }, id), "2020-of-the");
  const slug = publicationSlugBase({ year: 2024, title: "Supercalifragilistic ".repeat(6) }, id);
  assert.ok(slug.length <= 60, slug);
  assert.deepEqual(slugWords("A/B—Test, 2nd"), ["a", "b", "test", "2nd"]);
});

test("collisions get -2, -3 and shapes are validated", async () => {
  const taken = new Set(["bo-an-chen", "bo-an-chen-2"]);
  assert.equal(await uniqueSlug("bo-an-chen", (slug) => taken.has(slug)), "bo-an-chen-3");
  assert.equal(await uniqueSlug("new-one", () => false), "new-one");
  const long = "a".repeat(60);
  assert.equal(await uniqueSlug(long, (slug) => slug === long), `${"a".repeat(58)}-2`);
  assert.equal(slugProblem("bo-an-chen"), null);
  for (const bad of ["Bo-An", "bo--an", "-bo", "bo_an", "", "a".repeat(61)])
    assert.equal(slugProblem(bad), "INVALID", bad);
  assert.equal(slugProblem("workspace"), "RESERVED");
  assert.equal(slugProblem(id), "RESERVED");
});

test("app-generated ids share the CUID shape", () => {
  const ids = new Set(Array.from({ length: 1000 }, () => newId()));
  assert.equal(ids.size, 1000);
  for (const value of ids) assert.match(value, ID_PATTERN);
  assert.ok(newId(0) < newId(Date.now()));
});
