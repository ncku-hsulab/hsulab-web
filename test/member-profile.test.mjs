import assert from "node:assert/strict";
import { MemberError } from "../src/features/members/server/member-guard.server.ts";
import { test } from "node:test";
import {
  normalizeMemberProfile,
  applyOwnProfileChange,
  applyMemberChange,
} from "../src/features/members/server/member-admin.functions.ts";

const legacy = { displayName: "Member", title: null, bio: "Existing plain biography" };
const invalid = (error) => error instanceof MemberError && error.code === "INVALID";

test("member rich biography is sanitized and becomes a bounded plain summary", () => {
  const result = normalizeMemberProfile({
    ...legacy,
    bioHtml:
      '<h2>Research</h2><p onclick="alert(1)">Vision <a href="javascript:alert(1)">work</a><script>alert(1)</script></p>',
  });
  assert.equal(result.bio, "Research Vision work");
  assert.doesNotMatch(result.bioHtml, /onclick|script|javascript/);
  assert.equal(
    normalizeMemberProfile({ ...legacy, bioHtml: `<p>${"x".repeat(5000)}</p>` }).bio.length,
    4000,
  );
  assert.deepEqual(normalizeMemberProfile(legacy), legacy);
  assert.equal(normalizeMemberProfile({ ...legacy, bioHtml: "<p><br></p>" }).bio, null);
  assert.equal(normalizeMemberProfile({ ...legacy, bioHtml: null }).bioHtml, null);
});

test("member contacts reject unsafe URLs, credentials, invalid emails and excessive input", () => {
  for (const websiteUrl of [
    "javascript:alert(1)",
    "data:text/html,hello",
    "//example.org",
    "https://user:password@example.org",
    "https://example.org/\\evil",
    "https://example.org/\npath",
  ]) {
    assert.throws(() => normalizeMemberProfile({ ...legacy, websiteUrl }), invalid);
  }
  for (const websiteUrl of ["https://example.org/research?q=a", "http://example.org"]) {
    assert.equal(normalizeMemberProfile({ ...legacy, websiteUrl }).websiteUrl, websiteUrl);
  }
  assert.throws(() => normalizeMemberProfile({ ...legacy, publicEmail: "bad-email" }), invalid);
  assert.throws(() => normalizeMemberProfile({ ...legacy, secondaryEmail: "bad-email" }), invalid);
  assert.throws(() => normalizeMemberProfile({ ...legacy, bioHtml: "x".repeat(80001) }), invalid);
  assert.throws(() => normalizeMemberProfile({ ...legacy, office: "x".repeat(201) }), invalid);
});

test("profile writes reject unauthenticated callers before touching storage", async () => {
  for (const operation of [applyMemberChange, applyOwnProfileChange]) {
    await assert.rejects(operation(null, legacy), (error) => error.code === "FORBIDDEN");
    await assert.rejects(
      operation({ state: "unavailable" }, legacy),
      (error) => error.code === "UNAVAILABLE",
    );
  }
});
