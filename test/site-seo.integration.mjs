import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import sharp from "sharp";
import {
  resetSiteSeoGroup,
  saveSiteSeoGroup,
  storeShareImage,
} from "../src/features/site/server/site-seo.functions.ts";
import {
  readSiteSeo,
  readShareImage,
  legacyShareImageKey,
  shareImageKey,
} from "../src/features/site/server/site-seo.server.ts";
import { readObject, putObject } from "../src/server/object-storage.server.ts";
import { websiteDb } from "../src/server/db.server.ts";

// Needs the database and the S3_* settings (RustFS locally). The settings row present before
// the test is put back afterwards; the fixture member and its audit entries are removed.
const db = websiteDb();
const adminId = randomUUID();
const memberId = randomUUID();
const actor = (id, roles) => ({
  state: "authenticated",
  issuer: "https://seo-test.invalid",
  subject: id,
  roles,
  member: { id, displayName: "SEO test", title: null },
});
const before = await db.siteSeoSettings.findUnique({ where: { id: 1 } });
const startedAt = new Date();

after(async () => {
  try {
    await resetSiteSeoGroup(actor(adminId, ["admin"]), "image").catch(() => undefined);
    await db.siteSeoSettings.deleteMany({ where: { id: 1 } });
    if (before) {
      const { updatedAt: _updatedAt, ...row } = before;
      await db.siteSeoSettings.create({
        data: Object.fromEntries(
          Object.entries(row).map(([key, value]) => [key, value ?? undefined]),
        ),
      });
    }
    await db.contentAudit.deleteMany({
      where: {
        kind: "site-seo",
        actorMemberId: { in: [adminId, memberId] },
        createdAt: { gte: startedAt },
      },
    });
  } finally {
    await db.$disconnect();
  }
});

const home = {
  group: "home",
  titleZh: "測試標題｜成大",
  titleEn: "Test title",
  descriptionZh: "測試描述",
  descriptionEn: "Test description",
};

test("only administrators save; a save changes the published homepage metadata at once", async () => {
  for (const roles of [["member"], ["editor"]])
    await assert.rejects(
      saveSiteSeoGroup(actor(memberId, roles), home),
      (error) => error.code === "FORBIDDEN",
    );
  await assert.rejects(saveSiteSeoGroup(null, home), (error) => error.code === "FORBIDDEN");
  await assert.rejects(
    saveSiteSeoGroup(actor(adminId, ["admin"]), { ...home, titleEn: "" }),
    (error) => error.code === "INVALID",
  );

  await saveSiteSeoGroup(actor(adminId, ["admin"]), home);
  const seo = await readSiteSeo();
  assert.equal(seo.home.zh.title, "測試標題｜成大");
  assert.equal(seo.home.en.description, "Test description");
  const audit = await db.contentAudit.findFirst({
    where: { kind: "site-seo", actorMemberId: adminId, action: "seo-home" },
  });
  assert.ok(audit);

  await resetSiteSeoGroup(actor(adminId, ["admin"]), "home");
  assert.equal((await readSiteSeo()).home.zh.title, "HsuLab｜國立成功大學 敏求智慧運算學院");
  await assert.rejects(
    resetSiteSeoGroup(actor(memberId, ["editor"]), "home"),
    (error) => error.code === "FORBIDDEN",
  );
});

test("the share image is re-encoded to a 1200×630 JPEG without metadata and can be reset", async () => {
  const image = await sharp({
    create: { width: 1600, height: 1600, channels: 3, background: "#213c2e" },
  })
    .png()
    .withMetadata({ exif: { IFD0: { Copyright: "should-not-survive" } } })
    .toBuffer();
  await assert.rejects(
    storeShareImage(actor(memberId, ["editor"]), image),
    (error) => error.code === "FORBIDDEN",
  );
  await assert.rejects(
    storeShareImage(
      actor(adminId, ["admin"]),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    ),
    (error) => error.code === "INVALID" || error.code === "UNSUPPORTED",
  );
  await storeShareImage(actor(adminId, ["admin"]), image);
  const seo = await readSiteSeo();
  assert.equal(seo.shareImage.custom, true);
  assert.match(seo.shareImage.path, /^\/media\/site\/share-image\?v=\d+$/);
  const version = Number(
    new URL(seo.shareImage.path, "https://test.invalid").searchParams.get("v"),
  );
  const key = shareImageKey(version);
  const meta = await sharp(Buffer.from(await readObject(key))).metadata();
  assert.equal(meta.format, "jpeg");
  assert.deepEqual([meta.width, meta.height], [1200, 630]);
  assert.equal(meta.exif, undefined);

  await resetSiteSeoGroup(actor(adminId, ["admin"]), "image");
  assert.equal((await readSiteSeo()).shareImage.path, "/og/default.png");
  assert.equal(await readObject(key), null);
});

test("a failed replacement preserves the old object; reset racing an upload never deletes the winner", async () => {
  const admin = actor(adminId, ["admin"]);
  const image = await sharp({
    create: { width: 30, height: 30, channels: 3, background: "#124235" },
  })
    .png()
    .toBuffer();
  const replacement = await sharp({
    create: { width: 30, height: 30, channels: 3, background: "#ef3256" },
  })
    .png()
    .toBuffer();
  const legacy = new Date(Date.now() - 2000);
  await putObject(legacyShareImageKey, image, "image/png");
  await db.siteSeoSettings.update({ where: { id: 1 }, data: { shareImageUpdatedAt: legacy } });
  assert.deepEqual(Buffer.from(await readShareImage(legacy.getTime())), image);
  await storeShareImage(admin, image);
  assert.equal(await readObject(legacyShareImageKey), null);
  const current = async () =>
    (
      await db.siteSeoSettings.findUniqueOrThrow({ where: { id: 1 } })
    ).shareImageUpdatedAt?.getTime();
  const first = await current();
  const bytes = await readObject(shareImageKey(first));
  const trigger = "seo_rollback_" + adminId.replaceAll("-", "");
  await db.$executeRawUnsafe(
    `CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$ BEGIN IF NEW."actorMemberId" = '${adminId}' AND NEW."action" = 'share-image-set' THEN RAISE EXCEPTION 'test rollback'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`,
  );
  await db.$executeRawUnsafe(
    `CREATE TRIGGER "${trigger}" BEFORE INSERT ON "ContentAudit" FOR EACH ROW EXECUTE FUNCTION "${trigger}"()`,
  );
  try {
    await assert.rejects(storeShareImage(admin, replacement));
    assert.equal(await current(), first);
    assert.deepEqual(await readShareImage(first), bytes);
  } finally {
    await db.$executeRawUnsafe(`DROP TRIGGER "${trigger}" ON "ContentAudit"`);
    await db.$executeRawUnsafe(`DROP FUNCTION "${trigger}"()`);
  }
  await Promise.all([resetSiteSeoGroup(admin, "image"), storeShareImage(admin, replacement)]);
  assert.equal(await readObject(shareImageKey(first)), null);
  const winner = await current();
  if (winner) {
    const stored = await readObject(shareImageKey(winner));
    assert.ok(stored);
    assert.notDeepEqual(stored, bytes);
  } else assert.equal((await readSiteSeo()).shareImage.custom, false);
});
