import assert from "node:assert/strict";
import test from "node:test";
import * as oidc from "openid-client";
import { isRejectedUserInfoCredential, safeReturnPath } from "../src/identity.server.ts";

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
