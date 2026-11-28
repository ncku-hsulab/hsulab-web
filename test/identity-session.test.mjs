import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, mock, test } from "node:test";

const key = Symbol.for("identity-session-test");
let now = 1_000_000;
mock.method(Date, "now", () => now);
const state = {
  data: {
    issuer: "http://localhost:3002",
    subject: "subject",
    accessToken: "token",
    expiresAt: now + 300000,
  },
  info: {
    name: "Verified Name",
    email: "verified@hsulab.test",
    email_verified: true,
    hsulab_roles: ["website:admin"],
  },
  member: { id: "member", displayName: "Test", title: null },
  calls: 0,
  clears: 0,
  rejected: false,
  outage: false,
  snapshots: [],
  levels: [],
  dbFailure: false,
  provisions: [],
  audits: [],
  revoked: [],
  restored: 0,
  sweeps: 0,
};
globalThis[key] = state;
Object.assign(process.env, {
  WEBSITE_OIDC_ISSUER: "http://localhost:3002",
  WEBSITE_PUBLIC_ORIGIN: "http://localhost:5173",
  WEBSITE_OIDC_CLIENT_ID: "website",
  WEBSITE_OIDC_CLIENT_SECRET: "a".repeat(32),
  WEBSITE_SESSION_SECRET: "b".repeat(32),
});
const source = 'const state = globalThis[Symbol.for("identity-session-test")];';
const stubs = {
  "openid-client": `${source}
    export class WWWAuthenticateChallengeError extends Error { status = 401; }
    export class ResponseBodyError extends Error {}
    export const ClientSecretBasic = () => ({}); export const allowInsecureRequests = () => {};
    export async function discovery() { return {}; }
    export async function fetchUserInfo() { state.calls++; if(state.rejected) throw new WWWAuthenticateChallengeError(); if(state.outage) throw new Error('outage'); return state.info; }`,
  "@tanstack/react-start/server": `${source}
    export const getCookie = () => 'cookie';
    export async function useSession() { return {data:state.data, async clear(){state.clears++;}, async update(value){state.data=value;}}; }`,
  "@/server/db.server": `${source} export function websiteDb(){return {
    async $executeRaw(sql,...values) { if(state.dbFailure) throw new Error('database outage'); state.snapshots.push(values); return 1; },
    member:{
      async findUnique(){ if(state.dbFailure) throw new Error('database outage'); return state.member; },
    },
    async $transaction(run){
      const tx = {
        // Slug lookups: every address is free.
        memberSlugHistory:{async findUnique(){ return null; }},
        member:{async findUnique(){ return null; }, async create(input){
          state.provisions.push(input);
          state.member = {id:'provisioned-member',displayName:input.data.displayName,title:null};
          return state.member;
        }},
        contentAudit:{async create(input){ state.audits.push(input.data); }},
      };
      return run(tx);
    }
  };}`,
};
stubs["./identity-status.server"] = `${source}
  export async function markIdentityRevoked(issuer, subject, at) { state.revoked.push([issuer, subject, at]); return 1; }
  export async function clearIdentityRevoked() { state.restored++; return 0; }`;
stubs["./directory-sync.server"] = `${source}
  export function scheduleCentralAccountSync() { state.sweeps++; return true; }
  export async function fetchDirectory() { return []; }`;
// The notification role snapshot writes elsewhere, so the contact snapshots stay countable.
stubs.levels = `${source} export function websiteDb(){return {
  async $executeRaw(sql,...values) { if(state.dbFailure) throw new Error('database outage'); state.levels.push(values); return 1; },
};}`;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL?.endsWith("/admin-recipients.server.ts") &&
      specifier === "@/server/db.server"
    )
      return { url: "identity-test:levels", shortCircuit: true };
    if (
      ["/identity.server.ts", "/notification-email.server.ts"].some((path) =>
        context.parentURL?.endsWith(path),
      ) &&
      specifier in stubs
    )
      return { url: `identity-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("identity-test:"))
      return { format: "module", source: stubs[url.slice(14)], shortCircuit: true };
    return next(url, context);
  },
});
const { currentIdentity } = await import("../src/features/auth/server/identity.server.ts");
after(() => {
  hooks.deregister();
  mock.restoreAll();
  delete globalThis[key];
});

test("verified website roles provision private members; the identity cache and revocation remain bounded", async () => {
  assert.deepEqual((await currentIdentity()).roles, ["admin"]);
  assert.deepEqual(state.snapshots[0], [
    "verified@hsulab.test",
    new Date(now),
    state.data.issuer,
    state.data.subject,
    new Date(now),
    "verified@hsulab.test",
  ]);
  state.member = null;
  assert.equal(
    (await currentIdentity()).member.id,
    "provisioned-member",
    "a missing binding is provisioned even inside the verified cache window",
  );
  assert.equal(state.provisions.length, 1);
  assert.equal(state.provisions[0].data.isListed, false);
  assert.equal(state.provisions[0].data.displayName, "Verified Name");
  assert.equal(state.provisions[0].data.centralSubject, state.data.subject);
  assert.equal(state.provisions[0].data.centralIssuer, state.data.issuer);
  assert.equal(state.audits[0].action, "auto-create", "login provisioning is audited");
  assert.equal(state.audits[0].contentId, "provisioned-member");
  await currentIdentity();
  assert.equal(state.provisions.length, 1, "repeated checks do not create duplicates");
  state.info.hsulab_roles = ["website:member"];
  now += 29_999;
  assert.deepEqual((await currentIdentity()).roles, ["admin"], "two badge polls reuse one check");
  assert.equal(state.calls, 1);
  assert.equal(state.snapshots.length, 1, "cached identity does not write another snapshot");
  now++;
  assert.deepEqual((await currentIdentity()).roles, ["member"]);
  assert.equal(state.calls, 2);
  state.info.hsulab_roles = ["admin"];
  now += 30_000;
  assert.equal(await currentIdentity(), null, "global admin does not renew site access");
  assert.equal(state.provisions.length, 1, "global admin cannot provision a website member");
  assert.equal(state.clears, 1);
  assert.equal(state.snapshots.at(-1)[0], null, "removed website roles clear the contact snapshot");
  // The notification-recipient snapshot follows the verified level, and clears with it.
  assert.equal(state.levels[0][0], "admin");
  assert.equal(state.levels.at(-1)[0], null);
  // Portal answered that the account has no website role: sessionless channels stop.
  assert.deepEqual(state.revoked, [[state.data.issuer, state.data.subject, new Date(now)]]);
  const restoredBefore = state.restored;
  state.info.hsulab_roles = ["website:admin"];
  assert.deepEqual((await currentIdentity()).roles, ["admin"]);
  assert.equal(state.restored, restoredBefore + 1, "a verified sign-in clears the mark");
  assert.ok(state.sweeps >= 1, "an administrator's session schedules the directory check");
  state.outage = true;
  now += 30_000;
  const before = state.calls;
  assert.deepEqual(await currentIdentity(), { state: "unavailable" });
  assert.equal(state.calls, before + 1);
  assert.deepEqual(
    await currentIdentity(),
    { state: "unavailable" },
    "expired cache is not reused",
  );
  assert.equal(state.calls, before + 1, "an outage backs off instead of retrying every request");
  now += 2000;
  assert.deepEqual(await currentIdentity(), { state: "unavailable" });
  assert.equal(state.calls, before + 2, "UserInfo is retried after the backoff");
  now += 3999;
  await currentIdentity();
  assert.equal(state.calls, before + 2, "consecutive failures double the backoff");
  now += 1;
  state.outage = false;
  assert.deepEqual((await currentIdentity()).roles, ["admin"]);
  assert.equal(state.calls, before + 3);
  now += 30_000;
  state.rejected = true;
  const revokedBefore = state.revoked.length;
  assert.equal(await currentIdentity(), null);
  assert.equal(state.clears, 2);
  assert.equal(
    state.revoked.length,
    revokedBefore,
    "a rejected token (logout, email change, expiry) is not an account revocation",
  );
  state.rejected = false;
  state.dbFailure = true;
  assert.deepEqual(
    await currentIdentity(),
    { state: "unavailable" },
    "snapshot write failures remain observable",
  );
  state.dbFailure = false;
  state.info.email_verified = "true";
  assert.equal(await currentIdentity(), null);
  assert.equal(state.snapshots.at(-1)[0], null, "only the boolean verified claim is trusted");
});
