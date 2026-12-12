import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  applyContentChange,
  ContentError,
  readDraftDeletion,
} from "../src/features/content/server/content-admin.functions.ts";
import { readPublicPost } from "../src/features/content/server/public-posts.functions.ts";
import { readPublishedPage } from "../src/features/content/server/public-detail.functions.ts";
import { publishedSitemapEntries } from "../src/features/site/server/sitemap.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// One real DB check. Optional HTTP proof uses only the already-running local dev server.
test("published slug history preserves translations and privacy through rename, republish and rollback", async () => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.host, `127.0.0.1:${testDbPort}`, "Use local/CI container PostgreSQL");
  const db = websiteDb();
  const prefix = `slug-${randomUUID().slice(0, 8)}`;
  const memberId = randomUUID();
  const actor = {
    state: "authenticated",
    issuer: "https://slugs.example.invalid",
    subject: randomUUID(),
    roles: ["admin"],
    member: { id: memberId, displayName: "Synthetic slug check", title: null },
  };
  const ids = [];
  const pages = [];
  const reject = (error) => error instanceof ContentError && error.code === "DUPLICATE_SLUG";
  async function create(kind, suffix, extra = {}) {
    const row = await applyContentChange(actor, {
      action: "create",
      kind,
      slug: `${prefix}-${suffix}`,
      title: suffix,
      body: "Synthetic public body",
      ...extra,
    });
    (kind === "page" ? pages : ids).push(row.id);
    return row.id;
  }
  async function change(kind, id, action, extra = {}) {
    const row = await (kind === "page" ? db.customPage : db.post).findUniqueOrThrow({
      where: { id },
    });
    return applyContentChange(actor, {
      action,
      kind,
      id,
      version: row.version,
      ...(action === "update"
        ? { slug: row.slug, title: row.title, body: row.body, bodyFormat: row.bodyFormat }
        : {}),
      ...extra,
    });
  }
  async function http(path, status, location = null) {
    if (!process.env.SLUG_HTTP_ORIGIN) return;
    assert.equal(process.env.SLUG_HTTP_ORIGIN, "http://localhost:5173");
    const response = await fetch(process.env.SLUG_HTTP_ORIGIN + path, {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(response.status, status, path);
    if (location) {
      assert.equal(
        new URL(response.headers.get("location"), process.env.SLUG_HTTP_ORIGIN).pathname,
        location,
      );
      assert.equal(response.headers.get("cache-control"), "private, no-store");
    }
    await response.body?.cancel();
  }
  try {
    await db.member.create({
      data: {
        id: memberId,
        displayName: actor.member.displayName,
        centralIssuer: actor.issuer,
        centralSubject: actor.subject,
        isListed: false,
      },
    });
    // Imports after migration may publish directly, before CMS history is recorded.
    for (const kind of ["blog", "page"]) {
      const slug = `${prefix}-imported-${kind}`;
      const row = await (kind === "page" ? db.customPage : db.post).create({
        data: {
          slug,
          title: "Synthetic imported content",
          body: "Synthetic imported body",
          status: "PUBLISHED",
          publishedAt: new Date(),
          ...(kind === "blog" ? { kind: "BLOG", locale: "ZH" } : {}),
        },
      });
      (kind === "page" ? pages : ids).push(row.id);
      await change(kind, row.id, "unpublish");
      await change(kind, row.id, "update", { slug: `${slug}-new` });
      await change(kind, row.id, "publish");
      const target =
        kind === "page"
          ? (await readPublishedPage(slug, null)).item
          : await readPublicPost({ kind, slug, locale: "zh" });
      assert.equal(target.slug, `${slug}-new`);
    }
    const blog = await create("blog", "old");
    await change("blog", blog, "publish");
    // Editing or deleting a translation draft cannot change the original's live address.
    const draft = await change("blog", blog, "translate");
    ids.push(draft.id);
    await change("blog", draft.id, "update", { title: "New draft title" });
    await assert.rejects(
      change("blog", draft.id, "update", { slug: `${prefix}-draft` }),
      (error) => error.code === "CONFLICT",
    );
    const impact = await readDraftDeletion(actor, { kind: "blog", id: draft.id });
    await change("blog", draft.id, "delete", { impactKey: impact.impactKey });
    assert.equal((await db.post.findUniqueOrThrow({ where: { id: blog } })).slug, `${prefix}-old`);
    const translated = await change("blog", blog, "translate");
    ids.push(translated.id);
    await change("blog", translated.id, "publish");
    await change("blog", blog, "update", { slug: `${prefix}-pending`, title: "Kept in draft" });
    await change("blog", blog, "unpublish");
    const folded = await db.post.findUniqueOrThrow({ where: { id: blog } });
    assert.equal(folded.slug, `${prefix}-old`);
    assert.equal(folded.title, "Kept in draft");
    const siblingVersion = (await db.post.findUniqueOrThrow({ where: { id: translated.id } }))
      .version;
    await assert.rejects(
      change("blog", blog, "update", { slug: `${prefix}-new` }),
      (error) => error.code === "CONFLICT",
    );
    assert.equal(
      (await db.post.findUniqueOrThrow({ where: { id: translated.id } })).slug,
      `${prefix}-old`,
    );
    await change("blog", translated.id, "update", { slug: `${prefix}-new` });
    await change("blog", translated.id, "publish-update");
    const sibling = await db.post.findUniqueOrThrow({ where: { id: translated.id } });
    assert.equal(sibling.slug, `${prefix}-new`);
    assert.equal(sibling.status, "PUBLISHED");
    assert.equal(sibling.version, siblingVersion + 2);
    assert.ok(
      await db.contentAudit.findFirst({
        where: { contentId: sibling.id, version: sibling.version },
      }),
    );
    await assert.rejects(
      applyContentChange(actor, {
        action: "unpublish",
        kind: "blog",
        id: sibling.id,
        version: siblingVersion,
      }),
      (error) => error instanceof ContentError && error.code === "CONFLICT",
    );
    assert.equal(
      (await readPublicPost({ kind: "blog", slug: `${prefix}-old`, locale: "zh" })).locale,
      "en",
      "A published sibling remains available while the original is draft",
    );
    await change("blog", blog, "publish");
    await change("blog", blog, "update", { slug: `${prefix}-latest` });
    await change("blog", blog, "publish-update");
    for (const old of ["old", "new"]) {
      for (const locale of ["zh", "en"]) {
        const post = await readPublicPost({ kind: "blog", slug: `${prefix}-${old}`, locale });
        assert.equal(post.slug, `${prefix}-latest`);
        assert.equal(post.locale, locale);
        await http(`/${locale}/blogs/${prefix}-${old}`, 301, `/${locale}/blogs/${prefix}-latest`);
      }
      for (const locale of ["zh", "en"])
        await assert.rejects(create("blog", old, { locale }), reject);
    }
    await http(`/zh/blogs/${prefix}-latest`, 200);
    const entries = await publishedSitemapEntries();
    assert.ok(JSON.stringify(entries).includes(`${prefix}-latest`));
    assert.ok(!JSON.stringify(entries).includes(`${prefix}-old`));
    const news = await create("news", "old");
    await change("news", news, "publish");
    assert.equal(
      (await readPublicPost({ kind: "news", slug: `${prefix}-old`, locale: "zh" })).slug,
      `${prefix}-old`,
      "Namespaces remain independent",
    );
    const other = await create("blog", "occupied", { locale: "en" });
    await change("blog", blog, "unpublish");
    const unchanged = await db.post.findMany({
      where: { id: { in: [blog, sibling.id] } },
      orderBy: { id: "asc" },
    });
    await assert.rejects(change("blog", blog, "update", { slug: `${prefix}-occupied` }), reject);
    assert.deepEqual(
      await db.post.findMany({ where: { id: { in: [blog, sibling.id] } }, orderBy: { id: "asc" } }),
      unchanged,
    );
    assert.ok(other);
    await change("blog", sibling.id, "unpublish");
    assert.equal(await readPublicPost({ kind: "blog", slug: `${prefix}-old`, locale: "en" }), null);
    await http(`/en/blogs/${prefix}-old`, 404);

    const page = await create("page", "page-old");
    await change("page", page, "publish");
    await change("page", page, "unpublish");
    await change("page", page, "update", { slug: `${prefix}-page-new`, visibility: "INTERNAL" });
    await change("page", page, "publish");
    assert.equal(
      (await readPublishedPage(`${prefix}-page-old`, actor)).state,
      "not-found",
      "Historical public URLs never reveal an internal target",
    );
    assert.equal((await readPublishedPage(`${prefix}-page-new`, null)).state, "login");
    await http(`/zh/pages/${prefix}-page-old`, 404);
    await assert.rejects(create("page", "page-old"), reject);
    await change("page", page, "unpublish");
    await change("page", page, "update", { visibility: "PUBLIC" });
    await change("page", page, "publish");
    assert.equal(
      (await readPublishedPage(`${prefix}-page-old`, null)).item.slug,
      `${prefix}-page-new`,
    );
    await http(`/en/pages/${prefix}-page-old`, 301, `/en/pages/${prefix}-page-new`);
    await change("page", page, "unpublish");
    assert.equal((await readPublishedPage(`${prefix}-page-old`, null)).state, "login");

    // A failing audit must roll back the source, sibling, and remembered address together.
    const trigger = `slug_audit_${memberId.replaceAll("-", "")}`;
    await db.$executeRawUnsafe(
      `CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$ BEGIN IF NEW."contentId" = '${blog}' AND NEW."action" = 'update' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
    );
    await db.$executeRawUnsafe(
      `CREATE TRIGGER "${trigger}" BEFORE INSERT ON "ContentAudit" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
    );
    try {
      const before = await db.post.findMany({
        where: { id: { in: [blog, sibling.id] } },
        orderBy: { id: "asc" },
      });
      await assert.rejects(change("blog", blog, "update", { slug: `${prefix}-rollback` }));
      assert.deepEqual(
        await db.post.findMany({
          where: { id: { in: [blog, sibling.id] } },
          orderBy: { id: "asc" },
        }),
        before,
      );
      assert.equal(await db.postSlugHistory.count({ where: { slug: `${prefix}-rollback` } }), 0);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER "${trigger}" ON "ContentAudit"`);
      await db.$executeRawUnsafe(`DROP FUNCTION "${trigger}"()`);
    }
    console.log(
      "Slug history: real DB, translation versions, privacy, reservations, rollback and optional HTTP redirects passed.",
    );
  } finally {
    await db.contentAudit.deleteMany({ where: { actorMemberId: memberId } });
    await db.post.deleteMany({ where: { id: { in: ids } } });
    await db.customPage.deleteMany({ where: { id: { in: pages } } });
    await db.member.deleteMany({ where: { id: memberId } });
    await db.$disconnect();
  }
});
