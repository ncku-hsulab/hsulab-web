import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkAgainstDocsSite,
  checkDocLinks,
  docLinkUses,
  docsSiteContent,
} from "../docs-check.ts";
import { docLinkProblem, docUrl } from "../src/features/docs/links.ts";

test("every <DocLink> names a known topic and section", () => {
  assert.ok(docLinkUses().length > 0);
  assert.deepEqual(checkDocLinks(), []);
  assert.match(docLinkProblem({ file: "a.tsx", topic: "ghost" }) ?? "", /ghost/);
  assert.match(docLinkProblem({ file: "a.tsx", topic: "booking", section: "nope" }) ?? "", /nope/);
});

test("the known topics exist on the docs site (when hsulab-docs is checked out beside)", (t) => {
  const dir = docsSiteContent();
  if (!dir) return t.skip("hsulab-docs is not checked out beside this repository");
  assert.deepEqual(checkAgainstDocsSite(dir), []);
});

test("links go to the docs site by stable id", () => {
  assert.equal(
    docUrl({ topic: "booking", section: "ics" }),
    "https://docs.hsulab.net/t/booking#ics",
  );
});
