import assert from "node:assert/strict";
import test from "node:test";
import { hasLevel, websiteLevel } from "../src/features/auth/lib/website-level.ts";
import {
  canEditAnyPost,
  canEditEveryPost,
  canEditPost,
  canEditPublication,
  identityLevel,
  keepsSelfAsAuthor,
  ownItemsOnly,
  requireAdmin,
  requireEditor,
  requireMember,
  withSelfAsAuthor,
} from "../src/features/auth/server/permissions.server.ts";
import { visibleGroups, canOpen, phoneNav, subPages } from "../src/features/workspace/lib/nav.ts";

const identity = (roles, member = { id: "member-1" }) => ({
  state: "authenticated",
  issuer: "https://portal.invalid",
  subject: "subject-1",
  roles,
  member,
});
const refuse = (code) => Object.assign(new Error(code), { code });
const refused = (code) => (error) => error.code === code;

/** Records author lookups; `authored` lists the "table:id" rows naming member-1. */
function authorTables(authored) {
  const queries = [];
  const table = (name, key) => ({
    count: async ({ where }) => {
      queries.push({ table: name, where });
      const kindOk = name !== "postAuthor" || where.post?.kind === "BLOG";
      return kindOk && where.memberId === "member-1" && authored.includes(`${name}:${where[key]}`)
        ? 1
        : 0;
    },
  });
  return {
    queries,
    db: {
      postAuthor: table("postAuthor", "postId"),
      publicationAuthor: table("publicationAuthor", "publicationId"),
    },
  };
}

test("roles are hierarchical: admin includes editor includes member", () => {
  assert.equal(websiteLevel(["member", "admin"]), "admin");
  assert.equal(websiteLevel(["editor"]), "editor");
  assert.equal(websiteLevel(["member"]), "member");
  assert.equal(websiteLevel([]), null);
  assert.equal(hasLevel("admin", "editor"), true);
  assert.equal(hasLevel("editor", "member"), true);
  assert.equal(hasLevel("editor", "admin"), false);
  assert.equal(hasLevel("member", "editor"), false);
  assert.equal(hasLevel(null, "member"), false);
  assert.equal(identityLevel(identity(["editor"])), "editor");
  assert.equal(identityLevel(identity(["admin"], null)), null);
  assert.equal(identityLevel({ state: "unavailable" }), null);
  assert.equal(identityLevel(null), null);
});

test("requirements refuse below the level and report outages separately", () => {
  assert.throws(() => requireMember(null, refuse), refused("FORBIDDEN"));
  assert.throws(() => requireMember({ state: "unavailable" }, refuse), refused("UNAVAILABLE"));
  assert.throws(() => requireMember(identity(["member"], null), refuse), refused("FORBIDDEN"));
  assert.throws(() => requireMember(identity([]), refuse), refused("FORBIDDEN"));
  assert.throws(() => requireEditor(identity(["member"]), refuse), refused("FORBIDDEN"));
  assert.throws(() => requireAdmin(identity(["editor"]), refuse), refused("FORBIDDEN"));
  assert.deepEqual(requireEditor(identity(["admin"]), refuse), {
    level: "admin",
    actorIssuer: "https://portal.invalid",
    actorSubject: "subject-1",
    actorMemberId: "member-1",
  });
  assert.equal(ownItemsOnly(requireMember(identity(["member"]), refuse)), true);
  assert.equal(ownItemsOnly(requireMember(identity(["editor"]), refuse)), false);
});

test("members edit only blog posts and outputs whose stored authors include them", async () => {
  const member = requireMember(identity(["member"]), refuse);
  const { db, queries } = authorTables(["postAuthor:own-post", "publicationAuthor:own-output"]);
  assert.equal(await canEditPost(db, member, "own-post"), true);
  assert.equal(await canEditPost(db, member, "other-post"), false);
  assert.equal(await canEditPublication(db, member, "own-output"), true);
  assert.equal(await canEditPublication(db, member, "other-output"), false);
  assert.deepEqual(queries[0], {
    table: "postAuthor",
    where: { postId: "own-post", memberId: "member-1", post: { kind: "BLOG" } },
  });
  for (const roles of [["editor"], ["admin"]]) {
    const editor = requireMember(identity(roles), refuse);
    const before = queries.length;
    assert.equal(await canEditPost(db, editor, "other-post"), true);
    assert.equal(await canEditPublication(db, editor, "other-output"), true);
    assert.equal(queries.length, before, "editors need no authorship lookup");
  }
});

test("a member joins a translation group only through a post they edit, and renames only their own group", async () => {
  const member = requireMember(identity(["member"]), refuse);
  const editor = requireMember(identity(["editor"]), refuse);
  const { db } = authorTables(["postAuthor:own-zh", "postAuthor:own-en"]);
  // Creating with another member's slug would make the new post that post's translation.
  assert.equal(await canEditAnyPost(db, member, ["victim-zh"]), false);
  assert.equal(await canEditAnyPost(db, member, ["victim-zh", "own-zh"]), true);
  assert.equal(await canEditAnyPost(db, member, []), true, "a new slug is free");
  assert.equal(await canEditAnyPost(db, editor, ["victim-zh"]), true);
  // Renaming moves every sibling's address, so one foreign sibling refuses the rename.
  assert.equal(await canEditEveryPost(db, member, ["own-en"]), true);
  assert.equal(await canEditEveryPost(db, member, ["own-en", "victim-zh"]), false);
  assert.equal(await canEditEveryPost(db, member, []), true);
  assert.equal(await canEditEveryPost(db, editor, ["victim-zh"]), true);
});

test("a member's save keeps them as an author; new items add them when left out", () => {
  const member = requireMember(identity(["member"]), refuse);
  const editor = requireMember(identity(["editor"]), refuse);
  const others = [
    { memberId: "member-2", externalName: null },
    { memberId: null, externalName: "Ada" },
  ];
  assert.equal(keepsSelfAsAuthor(member, others), false);
  assert.equal(
    keepsSelfAsAuthor(member, [...others, { memberId: "member-1", externalName: null }]),
    true,
  );
  assert.equal(keepsSelfAsAuthor(editor, others), true);
  assert.deepEqual(withSelfAsAuthor(member, others), [
    ...others,
    { memberId: "member-1", externalName: null },
  ]);
  assert.deepEqual(withSelfAsAuthor(editor, others), others);
});

test("workspace navigation follows the level", () => {
  const keys = (level) =>
    visibleGroups(level).flatMap((group) => group.items.map((item) => item.key));
  // 網站分析 and 命令列工具 are first-level entries every member may open; 系統 is for administrators.
  assert.deepEqual(keys("member"), [
    "home",
    "calendar",
    "profile",
    "settings",
    "content",
    "analytics",
    "cli",
    "docs",
  ]);
  assert.deepEqual(keys("editor"), keys("member"));
  assert.deepEqual(keys("admin"), [
    "home",
    "calendar",
    "profile",
    "settings",
    "content",
    "analytics",
    "system",
    "cli",
    "docs",
  ]);
  assert.deepEqual(keys(null), []);
  const open = (level) => subPages.filter((item) => canOpen(item, level)).map((item) => item.key);
  assert.deepEqual(open("member"), [
    "blog",
    "publications",
    "cli-content",
    "cli-publications",
    "docs-topic",
  ]);
  assert.deepEqual(open("editor"), [
    "blog",
    "news",
    "page",
    "publications",
    "cli-content",
    "cli-publications",
    "docs-topic",
  ]);
  assert.deepEqual(open("admin"), [
    "blog",
    "news",
    "page",
    "publications",
    "members",
    "activity",
    "cli-content",
    "cli-publications",
    "docs-topic",
    "seo",
  ]);
});

test("phones show four tabs and put the other first-level pages under 「更多」", () => {
  const phone = (level) => {
    const { tabs, more } = phoneNav(level);
    return {
      tabs: tabs.map((item) => item.key),
      more: more.map((group) => [group.label, group.items.map((item) => item.key)]),
    };
  };
  assert.deepEqual(phone("member"), {
    tabs: ["home", "content", "calendar", "profile"],
    more: [
      ["個人", ["settings"]],
      ["管理", ["analytics"]],
      ["工具", ["cli", "docs"]],
    ],
  });
  assert.deepEqual(phone("admin").more, [
    ["個人", ["settings"]],
    ["管理", ["analytics", "system"]],
    ["工具", ["cli", "docs"]],
  ]);
  assert.deepEqual(phone(null), { tabs: [], more: [] });
});
