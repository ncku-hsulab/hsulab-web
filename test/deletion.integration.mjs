import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { registerHooks } from "node:module";
import { websiteDb } from "../src/server/db.server.ts";
import {
  applyContentChange,
  readDraftDeletion,
} from "../src/features/content/server/content-admin.functions.ts";
import {
  applyMemberDeletion,
  readMemberDeletion,
} from "../src/features/members/server/member-deletion.functions.ts";

// Run the real navigation query without TanStack's HTTP transport in this Node DB test.
const navigationHooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "@tanstack/react-start" &&
      context.parentURL?.endsWith("/page-navigation.functions.ts")
    )
      return {
        url: "data:text/javascript,export const createServerFn=()=>({handler:fn=>fn})",
        shortCircuit: true,
      };
    return nextResolve(specifier, context);
  },
});
const { getPublicPageLinks } =
  await import("../src/features/site/server/page-navigation.functions.ts");
navigationHooks.deregister();

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1", "deletion fixtures require the isolated local database");
assert.equal(url.port, testDbPort);
const db = websiteDb();
const members = [],
  posts = [],
  pages = [],
  publications = [],
  bookings = [],
  groups = [];
const actor = {
  state: "authenticated",
  issuer: "https://deletion.invalid",
  subject: randomUUID(),
  roles: ["admin"],
  member: { id: randomUUID(), displayName: "Deletion test", title: null },
};
// No website role; member-level ownership rules are covered in roles.integration.mjs.
const denied = { ...actor, roles: [] };
const code = (expected) => (error) => error.code === expected;
async function member(data = {}) {
  const row = await db.member.create({ data: { displayName: "Deletion fixture", ...data } });
  members.push(row.id);
  return row;
}
async function publication() {
  const row = await db.publication.create({
    data: { title: "Deletion fixture", type: "PROJECT", year: 2026, venue: "Local" },
  });
  publications.push(row.id);
  return row;
}
async function draft(kind, extra = {}) {
  const row = await applyContentChange(actor, {
    action: "create",
    kind,
    slug: `deletion-${randomUUID()}`,
    title: "Deletion draft",
    body: "Local fixture",
    ...extra,
  });
  (kind === "page" ? pages : posts).push(row.id);
  return { ...row, kind };
}
async function booking(requesterId) {
  const row = await db.booking.create({
    data: {
      requestKey: randomUUID(),
      requesterId,
      purpose: "Deletion test",
      startsAt: new Date("2030-01-01T01:00Z"),
      endsAt: new Date("2030-01-01T02:00Z"),
      timeZone: "UTC",
      expiresAt: new Date("2030-01-01"),
    },
  });
  bookings.push(row.id);
  return row;
}
before(async () => {
  await db.member.create({
    data: {
      id: actor.member.id,
      displayName: "Deletion admin",
      centralIssuer: actor.issuer,
      centralSubject: actor.subject,
    },
  });
  members.push(actor.member.id);
});
after(async () => {
  try {
    await db.notification.deleteMany({
      where: { OR: [{ recipientId: { in: members } }, { actorId: { in: members } }] },
    });
    await db.memberEvent.deleteMany({ where: { memberId: { in: members } } });
    await db.bookingParticipant.deleteMany({ where: { bookingId: { in: bookings } } });
    await db.booking.deleteMany({ where: { id: { in: bookings } } });
    await db.post.deleteMany({ where: { id: { in: posts } } });
    await db.customPage.deleteMany({ where: { id: { in: pages } } });
    await db.publication.deleteMany({ where: { id: { in: publications } } });
    await db.contentAudit.deleteMany({ where: { actorSubject: actor.subject } });
    await db.member.deleteMany({ where: { id: { in: members } } });
    await db.memberGroup.deleteMany({ where: { id: { in: groups } } });
  } finally {
    await db.$disconnect();
  }
});

test("all content kinds require admin, version and confirmed impact, then delete once", async () => {
  for (const kind of ["blog", "news", "page"]) {
    const row = await draft(kind);
    const preview = await readDraftDeletion(actor, { kind, id: row.id });
    assert.match(preview.impactKey, /^[a-f0-9]{64}$/);
    const confirmed = { ...row, action: "delete", impactKey: preview.impactKey };
    for (const identity of [null, denied, { ...actor, member: null }]) {
      const refusal = identity ? "FORBIDDEN" : "SIGNED_OUT";
      await assert.rejects(readDraftDeletion(identity, { kind, id: row.id }), code(refusal));
      await assert.rejects(applyContentChange(identity, confirmed), code(refusal));
    }
    await assert.rejects(applyContentChange(actor, { ...row, action: "delete" }), code("INVALID"));
    await assert.rejects(
      applyContentChange(actor, { ...confirmed, impactKey: "invalid" }),
      code("INVALID"),
    );
    await assert.rejects(
      applyContentChange(actor, { ...confirmed, impactKey: "0".repeat(64) }),
      code("CONFLICT"),
    );
    await assert.rejects(applyContentChange(actor, { ...confirmed, version: 2 }), code("CONFLICT"));
    const outcomes = await Promise.allSettled(
      [1, 2].map(() => applyContentChange(actor, confirmed)),
    );
    assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
    assert.equal(outcomes.find((outcome) => outcome.status === "rejected").reason.code, "CONFLICT");
    assert.equal(
      await (kind === "page" ? db.customPage : db.post).findUnique({ where: { id: row.id } }),
      null,
    );
    assert.equal(
      await db.contentAudit.count({ where: { contentId: row.id, action: "delete" } }),
      1,
    );
  }
});

test("published and formerly published content deletes after confirmation while retaining audit history", async () => {
  for (const kind of ["blog", "news", "page"]) {
    for (const unpublish of [false, true]) {
      const row = await draft(kind);
      await applyContentChange(actor, { ...row, action: "publish" });
      if (unpublish) await applyContentChange(actor, { ...row, action: "unpublish", version: 2 });
      const preview = await readDraftDeletion(actor, { kind, id: row.id });
      assert.equal(preview.counts.publishedState, unpublish ? 0 : 1);
      assert.equal(preview.counts.publicationHistory, unpublish ? 2 : 1);
      const history = await db.contentAudit.findMany({ where: { contentId: row.id } });
      await applyContentChange(actor, {
        kind,
        id: row.id,
        version: preview.version,
        impactKey: preview.impactKey,
        action: "delete",
      });
      assert.equal(
        await (kind === "page" ? db.customPage : db.post).findUnique({ where: { id: row.id } }),
        null,
      );
      for (const entry of history)
        assert.deepEqual(await db.contentAudit.findUnique({ where: { id: entry.id } }), entry);
    }
  }
});

test("deleting one language preserves its translation, authors, publication, tags and audit", async () => {
  const work = await publication();
  const row = await draft("blog", { publicationIds: [work.id], tags: ["local"] });
  const translated = await applyContentChange(actor, { ...row, action: "translate" });
  posts.push(translated.id);
  const translation = await db.post.findUniqueOrThrow({
    where: { id: translated.id },
    include: { authors: true, publications: true, tags: true },
  });
  const impact = await readDraftDeletion(actor, { kind: "blog", id: row.id });
  assert.equal(impact.counts.translations, 1);
  assert.equal(impact.counts.authors, 1);
  assert.equal(impact.counts.publications, 1);
  assert.equal(impact.counts.tags, 1);
  await applyContentChange(actor, { ...row, action: "delete", impactKey: impact.impactKey });
  assert.deepEqual(
    await db.post.findUniqueOrThrow({
      where: { id: translated.id },
      include: { authors: true, publications: true, tags: true },
    }),
    translation,
  );
  assert.ok(await db.publication.findUnique({ where: { id: work.id } }));
  assert.ok(await db.member.findUnique({ where: { id: actor.member.id } }));
  assert.equal(await db.postAuthor.count({ where: { postId: row.id } }), 0);
  assert.equal(await db.postPublication.count({ where: { postId: row.id } }), 0);
  assert.equal(await db.postTag.count({ where: { postId: row.id } }), 0);
  assert.equal(await db.contentAudit.count({ where: { contentId: row.id } }), 2);
});

test("a list row deletes every language of an article together, after its own review", async () => {
  const row = await draft("blog", { tags: ["local"] });
  const translated = await applyContentChange(actor, { ...row, action: "translate" });
  posts.push(translated.id);
  const single = await readDraftDeletion(actor, { kind: "blog", id: row.id });
  const impact = await readDraftDeletion(actor, { kind: "blog", id: row.id, scope: "article" });
  assert.equal(impact.counts.languages, 2);
  assert.equal(impact.counts.translations, 0);
  assert.equal(impact.counts.authors, 2);
  assert.notEqual(impact.impactKey, single.impactKey);
  // A key reviewed for one language does not confirm the whole article, and the other way.
  await assert.rejects(
    applyContentChange(actor, {
      ...row,
      action: "delete",
      scope: "article",
      impactKey: single.impactKey,
    }),
    code("CONFLICT"),
  );
  await assert.rejects(
    applyContentChange(actor, { ...row, action: "delete", impactKey: impact.impactKey }),
    code("CONFLICT"),
  );
  await assert.rejects(
    applyContentChange(denied, {
      ...row,
      action: "delete",
      scope: "article",
      impactKey: impact.impactKey,
    }),
  );
  await applyContentChange(actor, {
    ...row,
    action: "delete",
    scope: "article",
    impactKey: impact.impactKey,
  });
  assert.equal(await db.post.count({ where: { id: { in: [row.id, translated.id] } } }), 0);
  for (const id of [row.id, translated.id])
    assert.equal(
      await db.contentAudit.count({ where: { contentId: id, action: "delete" } }),
      1,
      "each language leaves its own delete record",
    );
});

test("changed incoming references and slug history reject stale confirmation; fresh confirmation retains referencing bodies", async () => {
  const row = await draft("page");
  const page = await db.customPage.findUniqueOrThrow({ where: { id: row.id } });
  const before = await readDraftDeletion(actor, { kind: "page", id: row.id });
  const referencing = await draft("blog", { body: `A reference /pages/${page.slug}` });
  const bodyBefore = await db.post.findUniqueOrThrow({ where: { id: referencing.id } });
  const impact = await readDraftDeletion(actor, { kind: "page", id: row.id });
  assert.equal(impact.version, before.version);
  assert.equal(impact.counts.incoming, 1);
  assert.notEqual(impact.impactKey, before.impactKey);
  await assert.rejects(
    applyContentChange(actor, { ...row, action: "delete", impactKey: before.impactKey }),
    code("CONFLICT"),
  );
  assert.ok(await db.customPage.findUnique({ where: { id: row.id } }));
  await applyContentChange(actor, { ...row, action: "delete", impactKey: impact.impactKey });
  assert.deepEqual(await db.post.findUniqueOrThrow({ where: { id: referencing.id } }), bodyBefore);
  const imported = await draft("news");
  const old = await readDraftDeletion(actor, { kind: "news", id: imported.id });
  await db.postSlugHistory.create({ data: { postId: imported.id, slug: `old-${randomUUID()}` } });
  await assert.rejects(
    applyContentChange(actor, { ...imported, action: "delete", impactKey: old.impactKey }),
    code("CONFLICT"),
  );
  const fresh = await readDraftDeletion(actor, { kind: "news", id: imported.id });
  assert.equal(fresh.counts.slugHistory, 1);
  await applyContentChange(actor, { ...imported, action: "delete", impactKey: fresh.impactKey });
  assert.equal(await db.postSlugHistory.count({ where: { postId: imported.id } }), 0);
});

test("deleting a published navigation page removes its computed link without affecting another page", async () => {
  const selected = await draft("page", { menuPlacement: "GROUP", navigationLabel: "Selected" });
  const other = await draft("page", { menuPlacement: "MAIN", navigationLabel: "Other" });
  await applyContentChange(actor, { ...selected, action: "publish" });
  await applyContentChange(actor, { ...other, action: "publish" });
  const selectedPage = await db.customPage.findUniqueOrThrow({ where: { id: selected.id } });
  const otherPage = await db.customPage.findUniqueOrThrow({ where: { id: other.id } });
  assert.ok((await getPublicPageLinks()).some((page) => page.slug === selectedPage.slug));
  const preview = await readDraftDeletion(actor, { kind: "page", id: selected.id });
  assert.equal(preview.counts.navigation, 1);
  await applyContentChange(actor, {
    ...selected,
    version: preview.version,
    action: "delete",
    impactKey: preview.impactKey,
  });
  const links = await getPublicPageLinks();
  assert.equal(
    links.some((page) => page.slug === selectedPage.slug),
    false,
  );
  assert.ok(links.some((page) => page.slug === otherPage.slug));
  assert.deepEqual(await db.customPage.findUniqueOrThrow({ where: { id: other.id } }), otherPage);
});

test("member deletion requires admin, current version and rechecks references after preview", async () => {
  const row = await member();
  const input = { id: row.id, version: 1, action: "delete" };
  for (const identity of [null, denied, { ...actor, member: null }]) {
    await assert.rejects(readMemberDeletion(identity, { id: row.id }), code("FORBIDDEN"));
    await assert.rejects(applyMemberDeletion(identity, input), code("FORBIDDEN"));
  }
  await assert.rejects(applyMemberDeletion(actor, { ...input, version: 2 }), code("CONFLICT"));
  assert.equal((await readMemberDeletion(actor, { id: row.id })).member.version, 1);
  const outcomes = await Promise.allSettled([1, 2].map(() => applyMemberDeletion(actor, input)));
  assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
  assert.equal(outcomes.find((outcome) => outcome.status === "rejected").reason.code, "CONFLICT");
  assert.equal(await db.member.findUnique({ where: { id: row.id } }), null);
});

test("group association permits member deletion while retaining the group and its other members", async () => {
  const group = await db.memberGroup.create({ data: { name: "Deletion test" } });
  groups.push(group.id);
  const target = await member({ groupId: group.id });
  const other = await member({ groupId: group.id });
  const preview = await readMemberDeletion(actor, { id: target.id });
  assert.equal(preview.member.grouped, true);
  await applyMemberDeletion(actor, { id: target.id, version: 1, action: "delete" });
  assert.equal(await db.member.findUnique({ where: { id: target.id } }), null);
  assert.ok(await db.memberGroup.findUnique({ where: { id: group.id } }));
  assert.equal((await db.member.findUniqueOrThrow({ where: { id: other.id } })).groupId, group.id);
});

test("photo audit history is retained when a member is deleted", async () => {
  const target = await member();
  const history = await db.contentAudit.create({
    data: {
      actorIssuer: actor.issuer,
      actorSubject: actor.subject,
      actorMemberId: actor.member.id,
      kind: "member",
      contentId: target.id,
      action: "avatar-remove",
      version: 1,
    },
  });
  const preview = await readMemberDeletion(actor, { id: target.id });
  assert.deepEqual(preview.photos, []);
  await applyMemberDeletion(actor, { id: target.id, version: 1, action: "delete" });
  assert.equal(await db.member.findUnique({ where: { id: target.id } }), null);
  assert.ok(await db.contentAudit.findUnique({ where: { id: history.id } }));
  assert.equal(
    await db.contentAudit.count({ where: { contentId: target.id, action: "delete" } }),
    1,
  );
});

test("every relation is deleted or detached with the member; hiding keeps them", async (t) => {
  const work = await publication();
  const post = await draft("news");
  const meeting = await booking(actor.member.id);
  const expiry = new Date("2030-01-01");
  const relations = {
    authorships: async (id) => {
      const row = await db.publicationAuthor.create({
        data: {
          publicationId: work.id,
          position: 10 + Math.floor(Math.random() * 1e6),
          memberId: id,
        },
      });
      return async () => {
        const after = await db.publicationAuthor.findUniqueOrThrow({ where: { id: row.id } });
        assert.equal(after.memberId, null);
        assert.equal(after.externalName, "Deletion member");
      };
    },
    postAuthorships: async (id) => {
      const row = await db.postAuthor.create({
        data: { postId: post.id, position: 10 + Math.floor(Math.random() * 1e6), memberId: id },
      });
      return async () => {
        const after = await db.postAuthor.findUniqueOrThrow({ where: { id: row.id } });
        assert.equal(after.memberId, null);
        assert.equal(after.externalName, "Deletion member");
      };
    },
    availabilityRules: (id) =>
      db.availabilityRule.create({
        data: { memberId: id, weekday: 1, startMinute: 60, endMinute: 120 },
      }),
    availabilityExceptions: (id) =>
      db.availabilityException.create({
        data: { memberId: id, startsAt: expiry, endsAt: new Date("2030-01-02") },
      }),
    bookingSettings: (id) => db.bookingSettings.create({ data: { memberId: id } }),
    requestedBookings: async (id) => {
      const own = await booking(id);
      await db.bookingParticipant.create({
        data: { bookingId: own.id, memberId: actor.member.id, invitedById: id, expiresAt: expiry },
      });
      // Each run uses its own hour; one member's calendar entries may not overlap.
      const startsAt = new Date(Date.UTC(2031, 0, 1) + Math.floor(Math.random() * 1e5) * 3_600_000);
      const entry = await db.memberEvent.create({
        data: {
          memberId: actor.member.id,
          bookingId: own.id,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 1_800_000),
          timeZone: "UTC",
        },
      });
      await db.notification.create({
        data: {
          subjectType: "booking",
          subjectId: own.id,
          recipientId: actor.member.id,
          topic: "booking.requested",
          category: "invitation",
          url: "/workspace/calendar",
          dedupeKey: randomUUID(),
        },
      });
      return async () => {
        assert.equal(await db.booking.findUnique({ where: { id: own.id } }), null);
        assert.equal(
          await db.memberEvent.findUnique({ where: { id: entry.id } }),
          null,
          "participant calendar entry",
        );
      };
    },
    participations: async (id) => {
      const row = await db.bookingParticipant.create({
        data: {
          bookingId: meeting.id,
          memberId: id,
          invitedById: actor.member.id,
          expiresAt: expiry,
        },
      });
      return async () => {
        assert.equal(await db.bookingParticipant.findUnique({ where: { id: row.id } }), null);
        assert.ok(
          await db.booking.findUnique({ where: { id: meeting.id } }),
          "others' booking stays",
        );
      };
    },
    invitationsSent: async (id) => {
      const guest = await member();
      const row = await db.bookingParticipant.create({
        data: { bookingId: meeting.id, memberId: guest.id, invitedById: id, expiresAt: expiry },
      });
      return async () => {
        const after = await db.bookingParticipant.findUniqueOrThrow({ where: { id: row.id } });
        assert.equal(after.invitedById, actor.member.id, "organizer becomes the inviter");
        await db.bookingParticipant.delete({ where: { id: row.id } });
      };
    },
    events: (id) =>
      db.memberEvent.create({
        data: { memberId: id, startsAt: expiry, endsAt: new Date("2030-01-02"), timeZone: "UTC" },
      }),
    notifications: (id) =>
      db.notification.create({
        data: {
          subjectType: "booking",
          subjectId: meeting.id,
          recipientId: id,
          topic: "booking.requested",
          category: "invitation",
          url: "/workspace/calendar",
          dedupeKey: randomUUID(),
        },
      }),
    notificationPreferences: (id) =>
      db.notificationPreference.create({
        data: { memberId: id, category: "booking", channel: "EMAIL", enabled: false },
      }),
    notificationSettings: (id) =>
      db.notificationSettings.create({ data: { memberId: id, quietStart: 1320, quietEnd: 420 } }),
    pushSubscriptions: (id) =>
      db.pushSubscription.create({
        data: {
          memberId: id,
          endpoint: `https://push.invalid/${id}`,
          p256dh: "test",
          auth: "test",
          label: "Local",
        },
      }),
    calendarFeed: (id) =>
      db.calendarFeed.create({
        data: { memberId: id, tokenHash: randomUUID(), tokenSealed: "local-fixture" },
      }),
    outboxActor: async (id) => {
      const row = await db.notification.create({
        data: {
          subjectType: "booking",
          subjectId: meeting.id,
          actorId: id,
          recipientId: actor.member.id,
          topic: "booking.requested",
          category: "invitation",
          url: "/workspace/calendar",
          dedupeKey: randomUUID(),
        },
      });
      return async () => {
        assert.equal(
          (await db.notification.findUniqueOrThrow({ where: { id: row.id } })).actorId,
          null,
        );
        await db.notification.delete({ where: { id: row.id } });
      };
    },
    auditActor: async (id) => {
      const row = await db.contentAudit.create({
        data: {
          actorIssuer: actor.issuer,
          actorSubject: actor.subject,
          actorMemberId: id,
          kind: "member",
          contentId: id,
          action: "update",
          version: 1,
        },
      });
      return async () => assert.ok(await db.contentAudit.findUnique({ where: { id: row.id } }));
    },
    avatar: (id) => db.member.update({ where: { id }, data: { avatarUpdatedAt: new Date() } }),
    centralIdentity: (id) =>
      db.member.update({
        where: { id },
        data: { centralIssuer: actor.issuer, centralSubject: randomUUID() },
      }),
  };
  for (const [relation, attach] of Object.entries(relations))
    await t.test(relation, async () => {
      const hidden = await member({ isListed: true, displayName: "Deletion member" });
      await attach(hidden.id);
      await applyMemberDeletion(actor, { id: hidden.id, version: 1, action: "hide" });
      assert.equal(
        (await db.member.findUniqueOrThrow({ where: { id: hidden.id } })).isListed,
        false,
      );

      const row = await member({ isListed: true, displayName: "Deletion member" });
      const verify = await attach(row.id);
      await applyMemberDeletion(actor, { id: row.id, version: 1, action: "delete" });
      assert.equal(await db.member.findUnique({ where: { id: row.id } }), null);
      if (typeof verify === "function") await verify();
    });
});
