import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { MemberError } from "../src/features/members/server/member-guard.server.ts";
import {
  applyMemberDirectory,
  readMemberDirectory,
} from "../src/features/members/server/member-directory.functions.ts";
import { readMemberDirectoryPage } from "../src/features/members/server/public-members.functions.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Run with: node --env-file=.env.local --import tsx --test test/member-directory.integration.mjs
const db = websiteDb();
const adminId = randomUUID();
const ids = [randomUUID(), randomUUID(), randomUUID()];
const actor = {
  state: "authenticated",
  issuer: "https://directory-test.invalid",
  subject: randomUUID(),
  roles: ["admin"],
  member: { id: adminId, displayName: "Directory admin", title: null },
};
const editor = { ...actor, subject: randomUUID(), roles: ["editor"] };
const rejected = (code) => (error) => error instanceof MemberError && error.code === code;
let original = null;

after(async () => {
  try {
    // Put the dev layout back exactly as it was (its groups, order and featured people).
    if (original) {
      const current = await readMemberDirectory(actor);
      await applyMemberDirectory(actor, {
        revision: current.revision,
        featured: original.featured,
        groups: original.groups,
        ungrouped: original.ungrouped,
      });
    }
    await db.contentAudit.deleteMany({
      where: { kind: "member", actorMemberId: adminId, contentId: "directory" },
    });
    await db.member.deleteMany({ where: { id: { in: [...ids, adminId] } } });
  } finally {
    await db.$disconnect();
  }
});

test("admins arrange featured people and ordered groups; the public page follows", async () => {
  await db.member.create({
    data: { id: adminId, displayName: "Directory admin", isListed: false },
  });
  for (const [index, id] of ids.entries())
    await db.member.create({
      data: { id, displayName: `目錄測試 ${index}`, isListed: index !== 2 },
    });
  await assert.rejects(readMemberDirectory(editor), rejected("FORBIDDEN"));

  const before = await readMemberDirectory(actor);
  original = {
    featured: before.featured,
    groups: before.groups.map(({ id, name, nameEn, members }) => ({ id, name, nameEn, members })),
    ungrouped: before.ungrouped.filter((id) => ![...ids, adminId].includes(id)),
  };
  const others = before.ungrouped.filter((id) => ![...ids, adminId].includes(id));
  const layout = {
    revision: before.revision,
    featured: [...before.featured, ids[0]],
    groups: [
      { id: null, name: "目錄測試・碩一", nameEn: "Test M1", members: [ids[2], ids[1]] },
      ...original.groups,
    ],
    ungrouped: [...others, adminId],
  };

  // A person may appear once; the revision guards against a stale arrangement.
  await assert.rejects(
    applyMemberDirectory(actor, { ...layout, ungrouped: [...layout.ungrouped, ids[0]] }),
    rejected("INVALID"),
  );
  await assert.rejects(
    applyMemberDirectory(actor, { ...layout, revision: before.revision + 5 }),
    rejected("CONFLICT"),
  );
  await assert.rejects(applyMemberDirectory(editor, layout), rejected("FORBIDDEN"));

  const saved = await applyMemberDirectory(actor, layout);
  assert.equal(saved.revision, before.revision + 1);
  const created = saved.groupIds[0];
  const after = await readMemberDirectory(actor);
  assert.ok(after.featured.includes(ids[0]));
  assert.deepEqual(after.groups.find((group) => group.id === created)?.members, [ids[2], ids[1]]);
  assert.equal(after.groups[0].id, created);
  assert.equal(
    (await db.contentAudit.count({ where: { contentId: "directory", actorMemberId: adminId } })) >
      0,
    true,
  );

  // Public: featured first with details; hidden members never appear.
  const page = await readMemberDirectoryPage("en");
  assert.equal(page.state, "ready");
  assert.ok(page.featured.some((person) => person.id === ids[0]));
  const tier = page.groups.find((group) => group.id === created);
  assert.equal(tier.name, "Test M1");
  assert.deepEqual(
    tier.items.map((item) => item.id),
    [ids[1]],
  );

  // Moving a featured person into a group clears the featured flag.
  const moved = await applyMemberDirectory(actor, {
    ...layout,
    revision: after.revision,
    featured: before.featured,
    groups: [
      { id: created, name: "目錄測試・碩一", nameEn: null, members: [ids[0], ids[2], ids[1]] },
      ...original.groups,
    ],
  });
  const row = await db.member.findUniqueOrThrow({ where: { id: ids[0] } });
  assert.equal(row.featured, false);
  assert.equal(row.groupId, created);
  assert.equal(row.groupPosition, 0);

  // Dropping the group keeps its people, ungrouped.
  await applyMemberDirectory(actor, {
    revision: moved.revision,
    featured: before.featured,
    groups: original.groups,
    ungrouped: [...others, adminId],
  });
  assert.equal(await db.memberGroup.count({ where: { id: created } }), 0);
  assert.equal((await db.member.findUniqueOrThrow({ where: { id: ids[1] } })).groupId, null);
});

test("roster counts only published works and picks one latest localized title per member", async () => {
  const member = await db.member.create({
    data: { displayName: "Credit fixture", isListed: true },
  });
  const paperIds = [randomUUID(), randomUUID(), randomUUID()];
  try {
    for (const [index, id] of paperIds.entries()) {
      await db.publication.create({
        data: {
          id,
          title: "成果 " + index,
          titleEn: "Work " + index,
          year: 2024 + index,
          venue: "Fixture",
          type: "PROJECT",
          status: index === 2 ? "DRAFT" : "PUBLISHED",
          publishedAt: index === 2 ? null : new Date(),
          authors: { create: { memberId: member.id, position: 1 } },
        },
      });
    }
    const page = await readMemberDirectoryPage("en");
    const card = page.groups.flatMap((group) => group.items).find((item) => item.id === member.id);
    assert.equal(card.outputCount, 2);
    assert.deepEqual(card.latestOutput, { title: "Work 1", year: 2025 });
  } finally {
    await db.publication.deleteMany({ where: { id: { in: paperIds } } });
    await db.member.delete({ where: { id: member.id } });
  }
});
