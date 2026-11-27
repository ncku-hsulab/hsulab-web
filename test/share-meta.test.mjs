import assert from "node:assert/strict";
import { test } from "node:test";
import {
  absoluteSiteUrl,
  defaultShareImage,
  shareMeta,
} from "../src/features/site/lib/share-meta.ts";
import { memberShareDescription } from "../src/features/members/lib/share-description.ts";
import {
  publicationDescription,
  scholarMeta,
} from "../src/features/publications/lib/scholar-meta.ts";
import { latestDate } from "../src/features/site/server/sitemap.server.ts";

const origin = "https://hsulab.test";
const value = (tags, key) =>
  tags.filter((tag) => (tag.name ?? tag.property) === key).map((tag) => tag.content);

test("share images are absolute and only from this site", () => {
  assert.equal(
    absoluteSiteUrl(origin, "/media/members/a/portrait"),
    `${origin}/media/members/a/portrait`,
  );
  for (const path of [
    "//evil.test/x.png",
    "https://evil.test/x.png",
    "/\\evil.test",
    "x.png",
    null,
  ])
    assert.equal(absoluteSiteUrl(origin, path), null);
  assert.equal(defaultShareImage(origin).url, `${origin}/og/default.png`);
});

test("share meta replaces every image tag together and mirrors title for X", () => {
  const plain = shareMeta({ title: "T", description: "D" });
  assert.deepEqual(value(plain, "twitter:title"), ["T"]);
  assert.deepEqual(value(plain, "og:type"), ["website"]);
  // Without its own picture the page keeps the root default: no image tags here.
  assert.equal(value(plain, "og:image").length, 0);
  const portrait = shareMeta({
    title: "T",
    description: "D",
    type: "profile",
    card: "summary",
    image: { url: `${origin}/p`, width: 900, height: 1200, alt: "Name" },
  });
  for (const key of ["og:image", "og:image:width", "og:image:height", "og:image:alt"])
    assert.equal(value(portrait, key).length, 1, key);
  assert.deepEqual(value(portrait, "og:image:height"), ["1200"]);
  assert.deepEqual(value(portrait, "twitter:card"), ["summary"]);
  assert.deepEqual(value(portrait, "twitter:image"), [`${origin}/p`]);
});

test("member description joins title, interests or bio and paper count", () => {
  const member = {
    displayName: "王小明",
    title: "博士生",
    researchInterests: "視覺定位、深度學習\n運動科學",
    bioText: "簡介",
    paperCount: 3,
  };
  assert.equal(
    memberShareDescription("zh", member),
    "博士生・視覺定位、深度學習、運動科學・3 篇相關論文",
  );
  assert.equal(
    memberShareDescription("en", {
      ...member,
      title: "PhD student",
      researchInterests: null,
      bioText: "Works on pose.",
      paperCount: 1,
    }),
    "PhD student · Works on pose. · 1 related paper",
  );
  assert.equal(
    memberShareDescription("zh", {
      ...member,
      title: null,
      researchInterests: null,
      bioText: null,
      paperCount: 0,
    }),
    "王小明",
  );
  const long = memberShareDescription("zh", {
    ...member,
    researchInterests: null,
    bioText: "字".repeat(400),
  });
  assert.equal(Array.from(long).length, 160);
  assert.ok(long.startsWith("博士生・"));
  assert.ok(long.endsWith("…・3 篇相關論文"));
});

const paper = {
  type: "CONFERENCE_PAPER",
  title: "譯名",
  originalTitle: "Original Title",
  year: 2026,
  venue: "CLEF 2026 Working Notes",
  pages: "4434–4454",
  summary: null,
  doi: "10.1234/abc",
  doiVerified: true,
  fullTextUrl: "https://ceur-ws.org/Vol-1/paper.pdf",
  authors: [
    { name: "陳柏安", citationName: "Bo-An Chen" },
    { name: "Pin-Hao Shen", citationName: "Pin-Hao Shen" },
  ],
};

test("publication description falls back to authors, venue and year", () => {
  assert.equal(
    publicationDescription(paper),
    "陳柏安, Pin-Hao Shen · CLEF 2026 Working Notes · 2026",
  );
  assert.equal(publicationDescription({ ...paper, summary: "  A   summary " }), "A summary");
});

test("Scholar tags list every author in order and only what is stored", () => {
  const tags = scholarMeta(paper, `${origin}/en/publications/p1`);
  assert.deepEqual(value(tags, "citation_title"), ["Original Title"]);
  assert.deepEqual(value(tags, "citation_author"), ["Bo-An Chen", "Pin-Hao Shen"]);
  assert.deepEqual(value(tags, "citation_publication_date"), ["2026"]);
  assert.deepEqual(value(tags, "citation_conference_title"), ["CLEF 2026 Working Notes"]);
  assert.equal(value(tags, "citation_journal_title").length, 0);
  assert.deepEqual(value(tags, "citation_firstpage"), ["4434"]);
  assert.deepEqual(value(tags, "citation_lastpage"), ["4454"]);
  assert.deepEqual(value(tags, "citation_doi"), ["10.1234/abc"]);
  assert.deepEqual(value(tags, "citation_pdf_url"), ["https://ceur-ws.org/Vol-1/paper.pdf"]);
  assert.deepEqual(value(tags, "citation_abstract_html_url"), [`${origin}/en/publications/p1`]);
  assert.equal(value(tags, "citation_language").length, 0);

  const journal = scholarMeta(
    {
      ...paper,
      type: "JOURNAL_ARTICLE",
      doiVerified: false,
      fullTextUrl: "https://x.test/abs",
      pages: "e123",
    },
    null,
  );
  assert.deepEqual(value(journal, "citation_journal_title"), ["CLEF 2026 Working Notes"]);
  for (const key of [
    "citation_doi",
    "citation_pdf_url",
    "citation_lastpage",
    "citation_abstract_html_url",
  ])
    assert.equal(value(journal, key).length, 0, key);
  assert.deepEqual(scholarMeta({ ...paper, type: "PROJECT" }, null), []);
});

test("sitemap lastmod takes the newest date and skips missing ones", () => {
  const a = new Date("2026-01-01T00:00:00Z");
  const b = new Date("2026-03-01T00:00:00Z");
  assert.equal(latestDate([a, undefined, b, null]), b);
  assert.equal(latestDate([]), undefined);
});

test("homepage metadata names the affiliation; the full name only in English", async () => {
  const { labStructuredData, homeKeywords } =
    await import("../src/features/site/lib/lab-identity.ts");
  const [organization, website] = labStructuredData("en", `${origin}/en`, `${origin}/logo.png`);
  assert.equal(organization.name, "HsuLab");
  assert.deepEqual(organization.alternateName, ["HSU Lab", "Health, Sports, and Uplift Lab"]);
  assert.equal(organization.parentOrganization.name, "Miin Wu School of Computing");
  const university = organization.parentOrganization.parentOrganization;
  assert.equal(university["@type"], "CollegeOrUniversity");
  assert.equal(university.name, "National Cheng Kung University");
  assert.deepEqual(university.alternateName, ["NCKU", "國立成功大學"]);
  assert.equal(website["@type"], "WebSite");
  const [zh] = labStructuredData("zh", `${origin}/zh`, `${origin}/logo.png`);
  assert.equal(zh.parentOrganization.name, "敏求智慧運算學院");
  assert.equal(zh.parentOrganization.parentOrganization.name, "國立成功大學");
  assert.equal(
    homeKeywords("zh"),
    "HsuLab、HSU Lab、Health, Sports, and Uplift Lab、NCKU、國立成功大學、敏求智慧運算學院",
  );
  assert.ok(homeKeywords("en").includes("Miin Wu School of Computing"));
  // The Chinese full name stays out of search and share metadata.
  const metadata = JSON.stringify([organization, website, zh, homeKeywords("zh")]);
  assert.ok(!metadata.includes("健康、運動與自我提升實驗室"));
});
