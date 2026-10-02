import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { websiteDb } from "../src/server/db.server.ts";

test("operator member bootstrap creates one hidden subject binding without overwriting profiles", async () => {
  const db = websiteDb();
  const issuer = "https://bootstrap-test.invalid";
  const subject = randomUUID();
  const run = (name = "Bootstrap test", origin = issuer) =>
    spawnSync("bun", ["deploy/bootstrap-member.ts", origin, subject, name], {
      env: { ...process.env, WEBSITE_OIDC_ISSUER: issuer },
      encoding: "utf8",
      timeout: 20000,
    });
  try {
    assert.equal(run("Bootstrap test", "https://other.invalid").status, 1);
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    const repeat = run();
    assert.equal(repeat.status, 0, repeat.stderr);
    assert.equal(JSON.parse(repeat.stdout).id, JSON.parse(first.stdout).id);
    assert.equal(run("Changed name").status, 1);
    const member = await db.member.findUniqueOrThrow({
      where: {
        centralIssuer_centralSubject: { centralIssuer: issuer, centralSubject: subject },
      },
    });
    assert.equal(member.displayName, "Bootstrap test");
    assert.equal(member.isListed, false);
    assert.equal(member.title, null);
    assert.equal(member.publicEmail, null);
    assert.equal(
      await db.contentAudit.count({ where: { contentId: member.id, action: "operator-create" } }),
      1,
    );
  } finally {
    const members = await db.member.findMany({
      where: { centralIssuer: issuer, centralSubject: subject },
      select: { id: true },
    });
    await db.contentAudit.deleteMany({
      where: { kind: "member", contentId: { in: members.map((m) => m.id) } },
    });
    await db.member.deleteMany({ where: { centralIssuer: issuer, centralSubject: subject } });
    await db.$disconnect();
  }
});
