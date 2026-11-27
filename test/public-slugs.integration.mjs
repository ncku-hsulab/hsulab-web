import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { applyMemberChange } from "../src/features/members/server/member-admin.functions.ts";
import { readPublicMember } from "../src/features/members/server/public-members.functions.ts";
import { findPublicOutput } from "../src/features/publications/server/public-output.server.ts";
import { changeSlug, SlugError } from "../src/server/public-slugs.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Public addresses: the current slug renders, an earlier slug or the id redirects.
const db = websiteDb();
const tag = randomUUID().slice(0, 8);
const adminId = randomUUID();
const created = { members: [], publications: [] };
const admin = {
  state: "authenticated",
  issuer: "https://slug-test.invalid",
  subject: randomUUID(),
  roles: ["admin"],
  member: { id: adminId, displayName: "Slug test admin", title: null },
};

after(async () => {
  try {
    await db.contentAudit.deleteMany({ where: { contentId: { in: created.members } } });
    await db.publication.deleteMany({ where: { id: { in: created.publications } } });
    await db.member.deleteMany({ where: { id: { in: created.members } } });
  } finally {
    await db.$disconnect();
  }
});

test("members get a slug from the English name; renames keep the old address", async () => {
  const first = await applyMemberChange(admin, {
    action: "create",
    displayName: "陳測試",
    displayNameEn: `Slug Test ${tag}`,
    title: null,
    bio: null,
    isListed: true,
  });
  const second = await applyMemberChange(admin, {
    action: "create",
    displayName: "陳測試二",
    displayNameEn: `Slug Test ${tag}`,
    title: null,
    bio: null,
    isListed: true,
  });
  created.members.push(first.id, second.id);
  const base = `slug-test-${tag}`;
  const one = await db.member.findUniqueOrThrow({ where: { id: first.id } });
  const two = await db.member.findUniqueOrThrow({ where: { id: second.id } });
  assert.equal(one.slug, base);
  assert.equal(two.slug, `${base}-2`);
  assert.match(one.id, /^c[a-z0-9]{24}$/);

  const current = await readPublicMember(base);
  assert.equal(current.id, first.id);
  assert.equal(current.redirect, false);
  assert.equal(current.canonicalUrl?.endsWith(`/zh/members/${base}`) ?? true, true);
  // The id answers too, marked for a redirect.
  const byId = await readPublicMember(first.id);
  assert.deepEqual([byId.slug, byId.redirect], [base, true]);

  const renamed = `${base}-renamed`;
  await applyMemberChange(admin, {
    action: "update",
    id: first.id,
    version: one.version,
    displayName: one.displayName,
    title: null,
    bio: null,
    isListed: true,
    slug: renamed,
  });
  const old = await readPublicMember(base);
  assert.deepEqual([old.id, old.slug, old.redirect], [first.id, renamed, true]);
  assert.equal((await readPublicMember(renamed)).redirect, false);

  // Someone else's current or earlier slug, a bad shape or a reserved word is refused.
  for (const [slug, code] of [
    [renamed, "DUPLICATE_SLUG"],
    [base, "DUPLICATE_SLUG"],
    ["Not Valid", "INVALID"],
    ["workspace", "INVALID"],
  ])
    await assert.rejects(
      applyMemberChange(admin, {
        action: "update",
        id: second.id,
        version: two.version,
        displayName: two.displayName,
        title: null,
        bio: null,
        isListed: true,
        slug,
      }),
      (error) => error.code === code,
      slug,
    );
  // Taking back one's own earlier slug works and leaves no stale history behind.
  const back = await db.member.findUniqueOrThrow({ where: { id: first.id } });
  await applyMemberChange(admin, {
    action: "update",
    id: first.id,
    version: back.version,
    displayName: back.displayName,
    title: null,
    bio: null,
    isListed: true,
    slug: base,
  });
  assert.equal((await readPublicMember(base)).redirect, false);
  assert.deepEqual(
    (await db.memberSlugHistory.findMany({ where: { memberId: first.id } })).map((row) => row.slug),
    [renamed],
  );
  // Hidden members stay hidden at every address.
  await db.member.update({ where: { id: first.id }, data: { isListed: false } });
  assert.equal(await readPublicMember(base), null);
  assert.equal(await readPublicMember(renamed), null);
  assert.equal(await readPublicMember(first.id), null);
});

test("published outputs resolve by slug, earlier slug and id; drafts by none", async () => {
  const slug = `2026-slug-test-${tag}`;
  const row = await db.publication.create({
    data: {
      slug,
      title: `Slug test ${tag}`,
      type: "CONFERENCE_PAPER",
      year: 2026,
      venue: "Test",
      status: "PUBLISHED",
      publishedAt: new Date(),
    },
  });
  created.publications.push(row.id);
  assert.equal((await findPublicOutput(slug, "zh")).redirect, false);
  await db.$transaction((tx) => changeSlug(tx, "publication", row.id, slug, `${slug}-new`));
  const moved = await findPublicOutput(slug, "en");
  assert.deepEqual([moved.id, moved.slug, moved.redirect], [row.id, `${slug}-new`, true]);
  assert.equal((await findPublicOutput(row.id, "en")).redirect, true);
  await assert.rejects(
    db.$transaction((tx) => changeSlug(tx, "publication", row.id, `${slug}-new`, "Bad Slug")),
    (error) => error instanceof SlugError && error.code === "INVALID",
  );
  await db.publication.update({ where: { id: row.id }, data: { status: "DRAFT" } });
  for (const address of [`${slug}-new`, slug, row.id])
    assert.equal(await findPublicOutput(address, "zh"), null);
});
