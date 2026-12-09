import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import {
  applyContentChange,
  ContentError,
} from "../src/features/content/server/content-admin.functions.ts";
import { readPublishedPage } from "../src/features/content/server/public-detail.functions.ts";
import { searchPublicContent } from "../src/features/search/server/public-search.functions.ts";
import { publishedSitemapEntries } from "../src/features/site/server/sitemap.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run: mise exec -- node --import tsx --test test/page-visibility.integration.mjs
// Only this run's unique slug prefix, audit actor, and member are cleaned up.
const db = websiteDb();
const prefix = `visibility-${randomUUID()}`;
const memberId = randomUUID();
const actor = {
  state: "authenticated",
  issuer: "https://page-visibility-test.invalid",
  subject: randomUUID(),
  roles: ["admin"],
  member: { id: memberId, displayName: "Visibility test member", title: null },
};
const member = { ...actor, roles: ["member"] };
const guest = { ...actor, roles: ["guest"] };
const unavailable = { state: "unavailable" };
const pages = [
  ["public", "PUBLIC", "PUBLISHED"],
  ["internal", "INTERNAL", "PUBLISHED"],
  ["public-draft", "PUBLIC", "DRAFT"],
  ["internal-draft", "INTERNAL", "DRAFT"],
].map(([name, visibility, status]) => ({
  id: randomUUID(),
  slug: `${prefix}-${name}`,
  title: `${prefix} ${name}`,
  body: `${prefix}-body-${name}`,
  visibility,
  status,
  publishedAt: status === "PUBLISHED" ? new Date() : null,
  menuPlacement: "GROUP",
  navigationLabel: name,
}));
const [publicPage, internalPage] = pages;

before(async () => {
  await db.member.create({
    data: {
      id: memberId,
      displayName: actor.member.displayName,
      centralIssuer: actor.issuer,
      centralSubject: actor.subject,
      isListed: false,
    },
  });
  await db.customPage.createMany({ data: pages });
});

after(async () => {
  try {
    await db.contentAudit.deleteMany({
      where: { kind: "page", actorIssuer: actor.issuer, actorSubject: actor.subject },
    });
    await db.customPage.deleteMany({ where: { slug: { startsWith: `${prefix}-` } } });
    await db.member.deleteMany({ where: { id: memberId } });
    assert.equal(await db.customPage.count({ where: { slug: { startsWith: `${prefix}-` } } }), 0);
  } finally {
    await db.$disconnect();
  }
});

test("published public pages remain readable anonymously and during identity outages", async () => {
  for (const identity of [null, guest, unavailable]) {
    const result = await readPublishedPage(publicPage.slug, identity);
    assert.equal(result.state, "ready");
    assert.equal(result.item.body, publicPage.body);
    assert.equal(result.item.visibility, "PUBLIC");
  }
});

test("internal pages return only a denial state to anonymous, unbound, or guest readers", async () => {
  const cases = [
    [null, "login"],
    [{ ...member, member: null }, "not-found"],
    [{ ...actor, member: null }, "not-found"],
    [guest, "not-found"],
    [{ ...member, roles: [] }, "not-found"],
    [unavailable, "unavailable"],
  ];
  for (const [identity, state] of cases) {
    // Exact shape forbids leaks of body, title, or other protected metadata.
    assert.deepEqual(await readPublishedPage(internalPage.slug, identity), { state });
  }
});

test("bound members, editors and administrators may read published internal pages", async () => {
  for (const identity of [member, { ...actor, roles: ["editor"] }, actor]) {
    const result = await readPublishedPage(internalPage.slug, identity);
    assert.equal(result.state, "ready");
    assert.equal(result.item.body, internalPage.body);
    assert.equal(result.item.visibility, "INTERNAL");
  }
});

test("drafts and missing pages reveal no content even to bound administrators", async () => {
  for (const slug of [...pages.slice(2).map((page) => page.slug), `${prefix}-missing`]) {
    for (const identity of [null, guest, member, actor, unavailable]) {
      // Anonymous visitors cannot tell a draft from a missing page or an internal one.
      const expected = identity === null ? "login" : "not-found";
      assert.deepEqual(await readPublishedPage(slug, identity), { state: expected });
    }
  }
});

test("public search and sitemap exclude internal and draft pages despite navigation opt-in", async () => {
  for (const type of ["all", "page"]) {
    const result = await searchPublicContent({ q: prefix, type, page: 1 });
    assert.equal(result.state, "ready");
    assert.deepEqual(
      result.items.map((item) => item.id),
      [publicPage.id],
    );
    assert.equal(result.hasMore, false);
    assert.deepEqual(result.moreKinds, []);
    const bodySearch = await searchPublicContent({ q: internalPage.body, type, page: 1 });
    assert.equal(bodySearch.state, "ready");
    assert.deepEqual(bodySearch.items, []);
    assert.equal(bodySearch.hasMore, false);
  }
  const paths = (await publishedSitemapEntries()).map((entry) => entry.path);
  assert.ok(paths.includes(`/zh/pages/${publicPage.slug}`));
  for (const page of pages.slice(1)) assert.ok(!paths.includes(`/zh/pages/${page.slug}`));
});

test("admin create/update persists visibility and navigation fields without weakening authorization", async () => {
  const fields = {
    kind: "page",
    slug: `${prefix}-admin`,
    title: `${prefix} admin page`,
    body: `${prefix}-admin-secret`,
  };
  let current = await applyContentChange(actor, {
    ...fields,
    action: "create",
    visibility: "INTERNAL",
    navigationLabel: "Internal guide",
    menuPlacement: "GROUP",
  });
  const stored = () => db.customPage.findUniqueOrThrow({ where: { id: current.id } });
  assert.equal((await stored()).visibility, "INTERNAL");
  assert.equal((await stored()).navigationLabel, "Internal guide");
  assert.equal((await stored()).menuPlacement, "GROUP");
  assert.equal((await stored()).menuPosition, 0);
  assert.deepEqual(await readPublishedPage(fields.slug, member), { state: "not-found" });

  current = await applyContentChange(actor, {
    ...fields,
    ...current,
    action: "update",
    visibility: "PUBLIC",
    navigationLabel: "Public guide",
    menuPlacement: "MAIN",
    menuPosition: 3,
  });
  assert.equal((await stored()).visibility, "PUBLIC");
  assert.equal((await stored()).navigationLabel, "Public guide");
  assert.equal((await stored()).menuPlacement, "MAIN");
  assert.equal((await stored()).menuPosition, 3);
  for (const invalid of [
    { menuPlacement: "FOOTER" },
    { menuPlacement: null },
    { menuPosition: -1 },
    { menuPosition: 1000 },
    { menuPosition: 1.5 },
    { showInNavigation: true },
  ])
    await assert.rejects(
      applyContentChange(actor, { ...fields, ...current, action: "update", ...invalid }),
      (error) => error instanceof ContentError && error.code === "INVALID",
    );
  assert.equal((await stored()).menuPlacement, "MAIN");
  current = await applyContentChange(actor, {
    ...fields,
    ...current,
    action: "update",
    visibility: "INTERNAL",
    navigationLabel: null,
    menuPlacement: "NONE",
  });
  current = await applyContentChange(actor, { ...fields, ...current, action: "update" });
  const row = await stored();
  assert.equal(row.visibility, "INTERNAL", "omitted fields must not reset visibility to public");
  assert.equal(row.navigationLabel, null);
  assert.equal(row.menuPlacement, "NONE");
  assert.equal(row.menuPosition, 3, "omitted position must survive a placement change");
  for (const identity of [null, guest, member, { ...actor, member: null }]) {
    await assert.rejects(
      applyContentChange(identity, {
        ...fields,
        ...current,
        action: "update",
        visibility: "PUBLIC",
      }),
      (error) =>
        error instanceof ContentError && error.code === (identity ? "FORBIDDEN" : "SIGNED_OUT"),
    );
  }
  assert.equal((await stored()).visibility, "INTERNAL");
  current = await applyContentChange(actor, { ...current, action: "publish" });
  assert.deepEqual(await readPublishedPage(fields.slug, null), { state: "login" });
  assert.equal((await readPublishedPage(fields.slug, member)).item.body, fields.body);
  assert.ok(
    !(await publishedSitemapEntries()).some((entry) => entry.path === `/zh/pages/${fields.slug}`),
  );
  const search = await searchPublicContent({ q: fields.body, type: "page", page: 1 });
  assert.equal(search.state, "ready");
  assert.deepEqual(search.items, []);

  const defaultPage = await applyContentChange(actor, {
    ...fields,
    slug: `${prefix}-default`,
    action: "create",
  });
  assert.equal(
    (await db.customPage.findUniqueOrThrow({ where: { id: defaultPage.id } })).visibility,
    "PUBLIC",
  );
});
