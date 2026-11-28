import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import * as oidc from "openid-client";
import {
  isRejectedRefreshCredential,
  isRejectedUserInfoCredential,
  LoginCallbackError,
  loginCallbackReason,
  safeReturnPath,
  websiteRoles,
} from "../src/features/auth/server/identity.server.ts";

test("website permissions require explicit app roles, never a central admin role", () => {
  for (const value of [
    undefined,
    "website:admin",
    ["admin"],
    ["member"],
    ["website:owner"],
    ["website:admin", null],
  ])
    assert.deepEqual(websiteRoles(value), []);
  assert.deepEqual(websiteRoles(["admin", "website:member"]), ["member"]);
  assert.deepEqual(websiteRoles(["website:editor"]), ["editor"]);
  assert.deepEqual(websiteRoles(["website:admin", "website:admin"]), ["admin"]);
});

test("SSO return path cannot redirect outside this website", () => {
  assert.equal(safeReturnPath("/workspace"), "/workspace");
  for (const unsafe of [
    null,
    "https://example.org",
    "//example.org",
    "/\\example.org",
    "/work\nspace",
    "/work\tspace",
    "/workspace\0",
    `/${"a".repeat(2049)}`,
  ])
    assert.equal(safeReturnPath(unsafe), "/workspace");
});

test("the /login page's return path uses the same rule as sign-in", async () => {
  const { safeReturnPath: shared } = await import("../src/features/auth/lib/return-path.ts");
  assert.equal(shared, safeReturnPath, "one rule for /login and /auth/login");
  // The router decodes search values first, so `?returnTo=/%5Cevil.example` arrives as `/\evil.example`.
  for (const unsafe of [undefined, 42, "/\\evil.example", "/\t/evil.example"])
    assert.equal(shared(unsafe), "/workspace");
  const route = readFileSync(new URL("../src/routes/login.tsx", import.meta.url), "utf8");
  assert.match(route, /returnTo: safeReturnPath\(search\.returnTo\)/);
});

test("UserInfo 401 is invalid credentials, not a provider outage", () => {
  const rejected = new oidc.WWWAuthenticateChallengeError("invalid token", {
    cause: [],
    response: new Response(null, { status: 401 }),
  });
  assert.equal(isRejectedUserInfoCredential(rejected), true);
  assert.equal(isRejectedUserInfoCredential(new Error("network outage")), false);
  assert.equal(
    isRejectedUserInfoCredential(
      new oidc.WWWAuthenticateChallengeError("provider unavailable", {
        cause: [],
        response: new Response(null, { status: 503 }),
      }),
    ),
    false,
  );
});

test("only invalid refresh grants end a website session", () => {
  const responseError = (error) =>
    new oidc.ResponseBodyError("OAuth response error", {
      cause: { error },
      response: new Response(null, { status: 400 }),
    });
  assert.equal(isRejectedRefreshCredential(responseError("invalid_grant")), true);
  assert.equal(isRejectedRefreshCredential(responseError("server_error")), false);
  assert.equal(isRejectedRefreshCredential(new Error("network outage")), false);
});

test("OIDC callback failures map to safe, actionable access states", () => {
  assert.equal(loginCallbackReason(new LoginCallbackError("expired")), "login-failed");
  assert.equal(loginCallbackReason(new LoginCallbackError("forbidden")), "forbidden");
  assert.equal(loginCallbackReason(new LoginCallbackError("unavailable")), "unavailable");
  assert.equal(loginCallbackReason(new Error("provider secret")), "unavailable");
});
