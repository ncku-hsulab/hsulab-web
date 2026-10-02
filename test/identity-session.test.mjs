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
  info: { email_verified: true, hsulab_roles: ["website:admin"] },
  member: { id: "member", displayName: "Test", title: null },
  calls: 0,
  clears: 0,
  rejected: false,
  outage: false,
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
  "@/server/db.server": `${source} export function websiteDb(){return {member:{async findUnique(){return state.member;}}};}`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith("/identity.server.ts") && specifier in stubs)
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

test("identity cache ends at 60 seconds; unlinks and provider failures cannot keep admin access", async () => {
  assert.deepEqual((await currentIdentity()).roles, ["admin"]);
  state.member = null;
  assert.equal(
    (await currentIdentity()).member,
    null,
    "binding is checked even inside the cache window",
  );
  state.info.hsulab_roles = ["website:member"];
  now += 59999;
  assert.deepEqual((await currentIdentity()).roles, ["admin"]);
  assert.equal(state.calls, 1);
  now++;
  assert.deepEqual((await currentIdentity()).roles, ["member"]);
  assert.equal(state.calls, 2);
  state.info.hsulab_roles = ["admin"];
  now += 60000;
  assert.equal(await currentIdentity(), null, "global admin does not renew site access");
  assert.equal(state.clears, 1);
  state.info.hsulab_roles = ["website:admin"];
  assert.deepEqual((await currentIdentity()).roles, ["admin"]);
  state.outage = true;
  now += 60000;
  assert.deepEqual(await currentIdentity(), { state: "unavailable" });
  state.outage = false;
  state.rejected = true;
  assert.equal(await currentIdentity(), null);
  assert.equal(state.clears, 2);
});
