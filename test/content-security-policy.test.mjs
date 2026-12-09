import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contentSecurityPolicy,
  trackerOrigin,
} from "../src/server/content-security-policy.server.ts";

const directive = (policy, name) =>
  policy.split("; ").find((part) => part.startsWith(`${name} `)) ?? "";

test("scripts run only with this request's nonce or from this origin", () => {
  const policy = contentSecurityPolicy("n1", {});
  assert.equal(directive(policy, "script-src"), "script-src 'self' 'nonce-n1'");
  assert.ok(
    !policy.includes("'unsafe-inline'") ||
      directive(policy, "style-src").includes("'unsafe-inline'"),
  );
  assert.ok(!directive(policy, "script-src").includes("unsafe-inline"));
  assert.ok(!directive(policy, "script-src").includes("unsafe-eval"));
});

test("the policy locks down framing, base URIs and plugins", () => {
  const policy = contentSecurityPolicy("n", {});
  assert.ok(policy.includes("base-uri 'self'"));
  assert.ok(policy.includes("object-src 'none'"));
  assert.ok(policy.includes("frame-ancestors 'none'"));
  assert.ok(policy.includes("default-src 'self'"));
});

test("a configured absolute analytics script adds its origin to scripts and connections", () => {
  const policy = contentSecurityPolicy("n", {
    UMAMI_SCRIPT_URL: "https://stats.example.org/script.js",
  });
  assert.equal(
    directive(policy, "script-src"),
    "script-src 'self' 'nonce-n' https://stats.example.org",
  );
  assert.equal(directive(policy, "connect-src"), "connect-src 'self' https://stats.example.org");
});

test("same-origin analytics paths add nothing", () => {
  assert.equal(trackerOrigin("/_hl/s.js"), null);
  assert.equal(trackerOrigin(undefined), null);
  assert.equal(trackerOrigin("not a url"), null);
  assert.equal(trackerOrigin("https://stats.example.org/x.js"), "https://stats.example.org");
});
