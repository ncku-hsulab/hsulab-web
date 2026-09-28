import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import sharp from "sharp";
import {
  removeStoredMemberPhoto,
  storeMemberPhoto,
} from "../src/features/members/server/member-photo.functions.ts";
import { readPhoto } from "../src/features/members/server/media.server.ts";
import { websiteDb } from "../src/shared/server/db.server.ts";

// Needs the S3_* settings (RustFS locally). Fixture rows and objects are removed afterwards.
const db = websiteDb();
const memberId = randomUUID();
const otherId = randomUUID();
const actor = (id, roles = ["member"]) => ({
  state: "authenticated",
  issuer: "https://photo-test.invalid",
  subject: id,
  roles,
  member: { id, displayName: "Photo test", title: null },
});

after(async () => {
  try {
    for (const kind of ["avatar", "portrait"])
      await removeStoredMemberPhoto(actor(memberId), { memberId, kind }).catch(() => undefined);
    await db.contentAudit.deleteMany({ where: { contentId: memberId } });
    await db.member.deleteMany({ where: { id: { in: [memberId, otherId] } } });
  } finally {
    await db.$disconnect();
  }
});

test("members store and remove their own photos; others cannot, and metadata is gone", async () => {
  await db.member.createMany({
    data: [
      { id: memberId, displayName: "Photo test" },
      { id: otherId, displayName: "Other" },
    ],
  });
  const image = await sharp({
    create: { width: 800, height: 600, channels: 3, background: "#557a3c" },
  })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: "should-not-survive" } } })
    .toBuffer();
  const whole = { x: 0, y: 0, width: 1, height: 1 };

  await assert.rejects(
    storeMemberPhoto(actor(otherId), { memberId, kind: "avatar", crop: whole, bytes: image }),
    (error) => error.code === "FORBIDDEN",
  );
  await assert.rejects(
    storeMemberPhoto(actor(memberId), {
      memberId,
      kind: "avatar",
      crop: whole,
      bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    }),
    (error) => error.code === "INVALID" || error.code === "UNSUPPORTED",
  );

  for (const kind of ["avatar", "portrait"]) {
    await storeMemberPhoto(actor(memberId), { memberId, kind, crop: whole, bytes: image });
    const stored = await readPhoto(memberId, kind);
    const meta = await sharp(Buffer.from(stored)).metadata();
    assert.equal(meta.format, "webp");
    assert.deepEqual([meta.width, meta.height], kind === "avatar" ? [512, 512] : [900, 1200]);
    assert.equal(meta.exif, undefined);
  }
  // An administrator may remove another member's photo.
  for (const kind of ["avatar", "portrait"])
    await removeStoredMemberPhoto(actor(otherId, ["admin"]), { memberId, kind });
  const row = await db.member.findUniqueOrThrow({ where: { id: memberId } });
  assert.equal(row.avatarUpdatedAt, null);
  assert.equal(row.portraitUpdatedAt, null);
  assert.equal(await readPhoto(memberId, "portrait"), null);
  const actions = (await db.contentAudit.findMany({ where: { contentId: memberId } })).map(
    (entry) => entry.action,
  );
  assert.deepEqual(actions.sort(), [
    "avatar-remove",
    "avatar-set",
    "portrait-remove",
    "portrait-set",
  ]);
});
