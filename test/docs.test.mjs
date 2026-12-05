import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDocs, docLinkUses, loadDocs } from "../docs-check.ts";
import { categories } from "../src/features/docs/content/categories.ts";
import { EMBED_NAMES } from "../src/features/docs/embed-names.ts";
import { docPath, readDocPath } from "../src/features/docs/links.ts";
import { parseBody } from "../src/features/docs/parse/markdown.ts";
import { parseTopic } from "../src/features/docs/parse/topic.ts";
import { createDocsIndex } from "../src/features/docs/search.ts";
import { createDocsSource } from "../src/features/docs/source.ts";
import { TOUR_IDS, tourHref } from "../src/features/docs/tours.ts";
import { docsProblems } from "../src/features/docs/validate.ts";

const topic = (
  front,
  body = "## 快速理解\n\n一句。\n\n## 技術細節\n\n### 細節 {#more}\n\n兩句。",
) =>
  `---\nid: sample\ntitle: 範例\ncategory: me\nsummary: 一行\naudience: [member]\n${front}---\n\n${body}\n`;

test("every topic parses and every link, tour and <DocLink> resolves", () => {
  assert.deepEqual(checkDocs(), []);
});

test("every category has topics and every topic has both layers", () => {
  const docs = loadDocs();
  assert.ok(docs.topics().length >= 4);
  for (const category of categories)
    assert.ok(
      docs.topics().some((entry) => entry.category === category.id),
      category.id,
    );
  for (const entry of docs.topics()) {
    assert.ok(entry.quick.length > 0, entry.id);
    assert.ok(entry.details.length > 0, entry.id);
  }
});

test("workspace pages link into 說明", () => {
  assert.ok(docLinkUses().length > 0);
});

test("unknown categories, broken links, missing tours and embeds are problems", () => {
  const source = createDocsSource(
    {
      "./content/sample.md": topic(
        "tours: [nope]\nrelated: [ghost]\n",
        "## 快速理解\n\n見 [這裡](doc:ghost#x)。\n\n::no-such\n\n## 技術細節\n\n細節。",
      ),
    },
    [{ id: "other", title: "其他", summary: "" }],
  );
  const problems = docsProblems(source, {
    embeds: EMBED_NAMES,
    tours: ["booking.create"],
    uses: [{ file: "page.tsx", topic: "sample", section: "missing" }],
  }).join("\n");
  for (const expected of ["不認得的分類「me」", "nope", "ghost", "no-such", "missing"])
    assert.ok(problems.includes(expected), `${expected} in:\n${problems}`);
});

test("front matter is strict and both layers are required, in order", () => {
  assert.throws(() => parseTopic("./content/sample.md", topic("color: red\n")));
  assert.throws(() => parseTopic("./content/other.md", topic("")));
  assert.throws(() => parseTopic("./content/sample.md", topic("audience: [owner]\n")));
  assert.throws(() =>
    parseTopic("./content/sample.md", topic("", "## 技術細節\n\n一。\n\n## 快速理解\n\n二。")),
  );
  assert.equal(parseTopic("./content/sample.md", topic("")).sections[0]?.id, "more");
  const wrapped = parseTopic("./content/sample.md", topic("keywords:\n  [a, b,\n  c]\n"));
  assert.deepEqual(wrapped.keywords, ["a", "b", "c"]);
});

test("the Markdown subset: tables, callouts and titled code", () => {
  const body = parseBody(
    [
      "## 快速理解",
      "",
      "| a | b |",
      "| - | - |",
      "| 1 | 2 |",
      "",
      "> [!WARN] 小心",
      "",
      "## 技術細節",
      "",
      "### 段落 {#part}",
      "",
      '```sh title="建立"',
      "hsulab new",
      "```",
    ].join("\n"),
  );
  assert.deepEqual(
    body.quick.map((block) => block.kind),
    ["table", "callout"],
  );
  assert.deepEqual(
    body.details.map((block) => block.kind),
    ["heading", "code"],
  );
});

test("search finds topics and sections, every word must match", () => {
  const index = createDocsIndex(loadDocs());
  assert.ok(index.search("預約").some((hit) => hit.topic === "booking"));
  assert.ok(index.search("hsulab").some((hit) => hit.topic === "cli"));
  assert.deepEqual(index.search("預約 zzzz-no-such-word"), []);
});

test("doc paths live under the workspace", () => {
  assert.equal(docPath({ topic: "booking", section: "ics" }), "/workspace/docs/booking#ics");
  assert.deepEqual(readDocPath("/workspace/docs/booking", "#ics"), {
    topic: "booking",
    section: "ics",
  });
  assert.equal(readDocPath("/workspace/calendar"), null);
});

test("「帶我做一次」 uses the agreed tour ids and starts them with ?tour= on their first page", () => {
  assert.deepEqual([...TOUR_IDS].sort(), [
    "booking.create",
    "post.write",
    "profile.update",
    "publication.add",
  ]);
  assert.equal(tourHref("post.write"), "/workspace/content?kind=blog&tour=post.write");
});
