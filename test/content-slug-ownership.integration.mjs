import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import {
  applyContentChange,
  ContentError,
} from "../src/features/content/server/content-admin.functions.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run with: node --env-file=.env.local --import tsx --test test/content-slug-ownership.integration.mjs
// A member cannot join or rename another member's translation group by reusing its slug.
const db = websiteDb();
const owner = randomUUID();
const other = randomUUID();
const postIds = [];
const slug = `slug-owner-${randomUUID().slice(0, 8)}`;
const actor = (memberId) => ({
  state: "authenticated",
  issuer: "https://slug-owner.invalid",
  subject: memberId,
  roles: ["member"],
  member: { id: memberId, displayName: "Slug ownership check", title: null },
});
const rejected = (code) => (error) => error instanceof ContentError && error.code === code;

after(async () => {
  try {
    await db.contentAudit.deleteMany({ where: { contentId: { in: postIds } } });
    await db.post.deleteMany({ where: { id: { in: postIds } } });
    await db.member.deleteMany({ where: { id: { in: [owner, other] } } });
  } finally {
    await db.$disconnect();
  }
});

test("a translation needs a post the actor edits in the group; a rename needs all of them", async () => {
  await db.member.createMany({
    data: [owner, other].map((id) => ({ id, displayName: "Slug ownership check" })),
  });
  const base = { kind: "blog", title: "Post", body: "Body", bodyFormat: "PLAIN" };
  const victim = await applyContentChange(actor(owner), {
    ...base,
    action: "create",
    slug,
    locale: "zh",
  });
  postIds.push(victim.id);
  await assert.rejects(
    applyContentChange(actor(other), { ...base, action: "create", slug, locale: "en" }),
    rejected("FORBIDDEN"),
    "another member cannot attach a translation to someone else's post",
  );
  // The owner may still add their own translation by slug.
  const translation = await applyContentChange(actor(owner), {
    ...base,
    action: "create",
    slug,
    locale: "en",
  });
  postIds.push(translation.id);
  // Co-authoring one sibling is not enough to move the other's address.
  await db.postAuthor.create({ data: { postId: translation.id, memberId: other, position: 1 } });
  const row = await db.post.findUniqueOrThrow({ where: { id: translation.id } });
  await assert.rejects(
    applyContentChange(actor(other), {
      ...base,
      action: "update",
      id: translation.id,
      version: row.version,
      slug: `${slug}-moved`,
      authors: [
        { memberId: owner, externalName: null },
        { memberId: other, externalName: null },
      ],
    }),
    rejected("FORBIDDEN"),
  );
  const stored = await db.post.findUniqueOrThrow({ where: { id: victim.id } });
  assert.equal(stored.slug, slug, "the owner's post keeps its address");
});
