import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultAffiliation,
  defaultKeywords,
  groupColumns,
  keywordChanges,
  overridesFor,
  resolveSiteSeo,
  seoGroupInput,
} from "../src/features/site/lib/site-seo.ts";
import { labStructuredData } from "../src/features/site/lib/lab-identity.ts";
import { jsonLd } from "../src/features/site/lib/structured-data.ts";
import { remainingSeoEdits } from "../src/features/site/lib/seo-draft.ts";
import { messages } from "../src/lib/i18n/messages.ts";

const origin = "https://hsulab.test";

test("an empty settings table publishes exactly the built-in defaults", () => {
  const seo = resolveSiteSeo(null);
  assert.equal(seo.home.zh.title, "HsuLab｜國立成功大學 敏求智慧運算學院");
  assert.equal(seo.home.en.title, "HsuLab | NCKU Miin Wu School of Computing");
  assert.equal(seo.home.zh.description, messages.zh.meta.homeDescription);
  assert.deepEqual(seo.home.zh.keywords, [
    "HsuLab",
    "HSU Lab",
    "Health, Sports, and Uplift Lab",
    "NCKU",
    "國立成功大學",
    "敏求智慧運算學院",
  ]);
  assert.deepEqual(seo.shareImage, {
    path: "/og/default.png",
    width: 1200,
    height: 630,
    custom: false,
  });
  assert.deepEqual(resolveSiteSeo({}), seo);
});

test("overrides replace only their fields; malformed stored values fall back", () => {
  const at = new Date("2026-11-28T00:00:00Z");
  const seo = resolveSiteSeo({
    homeTitleEn: "Custom",
    keywordsZh: ["甲", "乙"],
    keywordsEn: "not a list",
    universityAlternates: [1, 2],
    collegeNameEn: "School X",
    shareImageUpdatedAt: at,
  });
  assert.equal(seo.home.en.title, "Custom");
  assert.equal(seo.home.zh.title, messages.zh.meta.homeTitle);
  assert.deepEqual(seo.home.zh.keywords, ["甲", "乙"]);
  // The English default keywords follow the affiliation in effect.
  assert.ok(seo.home.en.keywords.includes("School X"));
  assert.deepEqual(seo.affiliation.university.alternates, []);
  assert.equal(seo.affiliation.college.name.zh, "敏求智慧運算學院");
  assert.deepEqual(seo.shareImage, {
    path: `/media/site/share-image?v=${at.getTime()}`,
    width: 1200,
    height: 630,
    custom: true,
  });
});

const home = {
  group: "home",
  titleZh: "標題",
  titleEn: "Title",
  descriptionZh: "描述",
  descriptionEn: "Description",
};

test("validation trims, strips control characters and enforces the limits", () => {
  const parsed = seoGroupInput.parse({ ...home, titleZh: "  標\u0000題 二 " });
  assert.equal(parsed.titleZh, "標 題 二");
  for (const bad of [
    { ...home, titleEn: "x".repeat(71) },
    { ...home, descriptionZh: "字".repeat(201) },
    { ...home, titleZh: " \u0007 " },
    { ...home, extra: 1 },
  ])
    assert.equal(seoGroupInput.safeParse(bad).success, false);
  const keywords = { group: "keywords", keywordsZh: ["a", "a", " "], keywordsEn: [] };
  assert.deepEqual(seoGroupInput.parse(keywords).keywordsZh, ["a"]);
  assert.equal(
    seoGroupInput.safeParse({
      ...keywords,
      keywordsEn: Array.from({ length: 21 }, (_, i) => `k${i}`),
    }).success,
    false,
  );
  assert.equal(
    seoGroupInput.safeParse({ ...keywords, keywordsEn: ["x".repeat(41)] }).success,
    false,
  );
  const organization = {
    nameZh: "大學",
    nameEn: "University",
    alternates: [],
    url: "https://u.test/",
  };
  const affiliation = { group: "affiliation", university: organization, college: organization };
  assert.equal(seoGroupInput.safeParse(affiliation).success, true);
  for (const url of ["http://u.test/", "javascript:alert(1)", "/relative", "https://a:b@u.test/"])
    assert.equal(
      seoGroupInput.safeParse({ ...affiliation, college: { ...organization, url } }).success,
      false,
      url,
    );
});

test("values equal to the defaults are stored as null so later default changes apply", () => {
  const current = resolveSiteSeo(null);
  const columns = overridesFor(
    seoGroupInput.parse({
      ...home,
      titleZh: messages.zh.meta.homeTitle,
      descriptionZh: messages.zh.meta.homeDescription,
    }),
    current,
  );
  assert.equal(columns.homeTitleZh, null);
  assert.equal(columns.homeDescriptionZh, null);
  assert.equal(columns.homeTitleEn, "Title");
  const keywordColumns = overridesFor(
    { group: "keywords", keywordsZh: defaultKeywords("zh"), keywordsEn: ["x"] },
    current,
  );
  assert.deepEqual(keywordColumns, { keywordsZh: null, keywordsEn: ["x"] });
  const university = defaultAffiliation.university;
  const affiliationColumns = overridesFor(
    {
      group: "affiliation",
      university: {
        nameZh: university.name.zh,
        nameEn: university.name.en,
        alternates: university.alternates,
        url: university.url,
      },
      college: { nameZh: "新學院", nameEn: "New School", alternates: [], url: "https://c.test/" },
    },
    current,
  );
  assert.equal(affiliationColumns.universityNameZh, null);
  assert.equal(affiliationColumns.universityAlternates, null);
  assert.equal(affiliationColumns.collegeNameZh, "新學院");
  for (const group of ["home", "keywords", "affiliation"])
    assert.ok(groupColumns[group].length > 0);
});

test("structured data uses the page language's names and escapes saved text", () => {
  const affiliation = resolveSiteSeo({ collegeNameEn: "</script><b>x" }).affiliation;
  const [organization, website] = labStructuredData(
    "en",
    `${origin}/en`,
    `${origin}/l.png`,
    affiliation,
  );
  assert.deepEqual(organization.alternateName, ["HSU Lab", "Health, Sports, and Uplift Lab"]);
  assert.equal(organization.parentOrganization.name, "</script><b>x");
  assert.deepEqual(organization.parentOrganization.alternateName, ["敏求智慧運算學院"]);
  const university = organization.parentOrganization.parentOrganization;
  assert.equal(university["@type"], "CollegeOrUniversity");
  assert.equal(university.name, "National Cheng Kung University");
  assert.deepEqual(university.alternateName, ["NCKU", "國立成功大學"]);
  assert.equal(website["@type"], "WebSite");
  assert.ok(!jsonLd(organization).includes("<"));
  const [zh] = labStructuredData(
    "zh",
    `${origin}/zh`,
    `${origin}/l.png`,
    resolveSiteSeo(null).affiliation,
  );
  assert.equal(zh.parentOrganization.name, "敏求智慧運算學院");
  assert.deepEqual(zh.parentOrganization.parentOrganization.alternateName, [
    "NCKU",
    "National Cheng Kung University",
  ]);
  // The Chinese full name stays out of search and share metadata.
  const metadata = JSON.stringify([organization, zh, resolveSiteSeo(null).home]);
  assert.ok(!metadata.includes("健康、運動與自我提升實驗室"));
});

test("the built-in descriptions fit the recommended lengths", () => {
  const seo = resolveSiteSeo(null);
  assert.ok(Array.from(seo.home.zh.description).length <= 80);
  assert.ok(Array.from(seo.home.en.description).length <= 160);
  assert.ok(seo.home.zh.description.includes("國立成功大學（NCKU）敏求智慧運算學院"));
  assert.ok(seo.home.zh.description.includes("Health, Sports, and Uplift Lab"));
});

test("saving Chinese keywords leaves inherited long English names untouched", () => {
  for (const length of [41, 80]) {
    const seo = resolveSiteSeo({ universityNameEn: "x".repeat(length) });
    const saved = { zh: seo.home.zh.keywords, en: seo.home.en.keywords };
    const input = keywordChanges(saved, { ...saved, zh: ["新"] });
    assert.deepEqual(overridesFor(seoGroupInput.parse(input), seo), { keywordsZh: ["新"] });
    const cleared = keywordChanges(saved, { ...saved, en: [] });
    assert.deepEqual(overridesFor(seoGroupInput.parse(cleared), seo), { keywordsEn: [] });
  }
});

test("SEO reload acknowledges only submitted edits and keeps typing during a save", () => {
  const submitted = { zh: { title: "標題" }, en: { title: "Title" } };
  const newer = { ...submitted, zh: { title: "下個標題" } };
  assert.deepEqual(remainingSeoEdits(submitted, submitted), {});
  assert.deepEqual(remainingSeoEdits(newer, submitted), { zh: newer.zh });
  assert.deepEqual(remainingSeoEdits(submitted, { zh: ["關鍵字"] }), submitted);
});
