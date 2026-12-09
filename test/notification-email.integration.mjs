import { testDbPort } from "./local-db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, test } from "node:test";
import { websiteDb } from "../src/server/db.server.ts";
import { syncNotificationEmail } from "../src/features/auth/server/notification-email.server.ts";
import { readPublicMember } from "../src/features/members/server/public-members.functions.ts";
import { readAdminMember } from "../src/features/members/server/member-admin.functions.ts";

const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(dbUrl.hostname));
assert.equal(dbUrl.port, testDbPort);
const db = websiteDb();
const id = randomUUID();
const subject = randomUUID();
const otherSubject = randomUUID();
const issuer = "https://notification-email.invalid";
const actor = { state: "authenticated", issuer, subject, roles: ["admin"], member: { id } };
globalThis[Symbol.for("notification-email-test")] = actor;
const source = 'const actor = globalThis[Symbol.for("notification-email-test")];';
const stubs = {
  "@tanstack/react-start": `export function createServerFn() { let schema; return { validator(value) { schema=value; return this; }, handler(fn) { return args => fn({data:schema.parse(args.data)}); } }; }`,
  "@tanstack/react-start/server": "export function setResponseHeader() {}",
  "@/features/auth/server/identity.server": `${source} export async function currentIdentity(){return actor;} export async function fetchCentralAccounts({subject}){return [{subject}];}`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith("/member-accounts.functions.ts") && specifier in stubs)
      return { url: `notification-email-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    const prefix = "notification-email-test:";
    if (url.startsWith(prefix))
      return { format: "module", source: stubs[url.slice(prefix.length)], shortCircuit: true };
    return next(url, context);
  },
});
const { linkMemberAccount } =
  await import("../src/features/members/server/member-accounts.functions.ts");
const read = () => db.member.findUniqueOrThrow({ where: { id } });
const sync = (
  email,
  email_verified,
  observedAt,
  claimedSubject = subject,
  claimedIssuer = issuer,
) =>
  syncNotificationEmail(
    claimedIssuer,
    claimedSubject,
    { email, email_verified },
    new Date(observedAt),
  );
after(async () => {
  try {
    await db.contentAudit.deleteMany({ where: { kind: "member", contentId: id } });
    await db.member.deleteMany({ where: { id } });
  } finally {
    hooks.deregister();
    delete globalThis[Symbol.for("notification-email-test")];
    await db.$disconnect();
  }
});

test("verified private contact snapshots preserve public profiles, ordering and account boundaries", async () => {
  const before = await db.member.create({
    data: {
      id,
      displayName: "Private notification fixture",
      isListed: true,
      centralIssuer: issuer,
      centralSubject: subject,
      publicEmail: "public@hsulab.test",
      secondaryEmail: "secondary@hsulab.test",
    },
  });
  await sync("wrong@hsulab.test", true, 1000, subject, "https://another-issuer.invalid");
  await sync("wrong@hsulab.test", true, 1000, otherSubject);
  assert.equal((await read()).notificationEmail, null, "no email matching or cross-issuer writes");
  await sync("private@hsulab.test", true, 1000);
  const first = await read();
  assert.equal(first.notificationEmail, "private@hsulab.test");
  assert.equal(first.notificationEmailObservedAt.getTime(), 1000);
  assert.equal(first.updatedAt.getTime(), before.updatedAt.getTime());
  assert.equal(first.version, before.version);
  assert.equal(
    await sync("private@hsulab.test", true, 1500),
    0,
    "an unchanged address is not rewritten",
  );
  assert.equal((await read()).notificationEmailObservedAt.getTime(), 1000);
  for (const output of [await readPublicMember(id), await readAdminMember(actor, { id })]) {
    assert.ok(output);
    assert.ok(!("notificationEmail" in output));
    assert.ok(!JSON.stringify(output).includes("private@hsulab.test"));
  }
  await Promise.all([sync("new@hsulab.test", true, 3000), sync("old@hsulab.test", true, 2000)]);
  await sync("replayed@hsulab.test", true, 3000);
  assert.equal((await read()).notificationEmail, "new@hsulab.test");
  for (const [email, verified, time] of [
    ["not-an-email", true, 4000],
    ["unverified@hsulab.test", false, 5000],
    ["string@hsulab.test", "true", 6000],
    [undefined, true, 7000],
    ["x".repeat(255) + "@hsulab.test", true, 8000],
  ]) {
    await sync(email, verified, time);
    assert.equal(
      (await read()).notificationEmail,
      null,
      "invalid contacts never fall back to public email",
    );
  }
  await sync("private@hsulab.test", true, 9000);
  assert.equal(
    (await linkMemberAccount({ data: { id, version: 99, subject: null } })).error,
    "CONFLICT",
  );
  assert.equal((await read()).notificationEmail, "private@hsulab.test");
  assert.equal((await linkMemberAccount({ data: { id, version: 1, subject: null } })).ok, true);
  assert.equal((await read()).notificationEmail, null);
  assert.equal((await read()).notificationEmailObservedAt, null);
  await sync("late@hsulab.test", true, 10000);
  assert.equal(
    (await read()).notificationEmail,
    null,
    "late UserInfo cannot write to an unbound member",
  );
  assert.equal(
    (await linkMemberAccount({ data: { id, version: 2, subject: otherSubject } })).ok,
    true,
  );
  await sync("old-account@hsulab.test", true, 11000);
  assert.equal((await read()).notificationEmail, null);
  await sync("new-account@hsulab.test", true, 12000, otherSubject);
  assert.equal((await read()).notificationEmail, "new-account@hsulab.test");
  assert.equal((await linkMemberAccount({ data: { id, version: 3, subject } })).ok, true);
  const final = await read();
  assert.equal(
    final.notificationEmail,
    null,
    "direct rebind also clears the previous account's address",
  );
  assert.equal(final.notificationEmailObservedAt, null);
  assert.equal(final.publicEmail, before.publicEmail);
  assert.equal(final.secondaryEmail, before.secondaryEmail);
});
