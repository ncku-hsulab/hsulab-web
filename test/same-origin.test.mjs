import assert from "node:assert/strict";
import { test } from "node:test";
import { sameOriginRequest } from "../src/features/auth/lib/same-origin.ts";

const post = (headers) =>
  new Request("https://hsulab.net/auth/logout", { method: "POST", headers });

test("own form posts pass even when the browser sends Origin: null", () => {
  assert.equal(sameOriginRequest(post({ origin: "https://hsulab.net" })), true);
  assert.equal(sameOriginRequest(post({ origin: "null", "sec-fetch-site": "same-origin" })), true);
  assert.equal(sameOriginRequest(post({ "sec-fetch-site": "same-origin" })), true);
});

test("cross-site and unproven posts are refused", () => {
  assert.equal(sameOriginRequest(post({ origin: "https://evil.example" })), false);
  assert.equal(
    sameOriginRequest(post({ origin: "https://evil.example", "sec-fetch-site": "same-origin" })),
    false,
  );
  assert.equal(sameOriginRequest(post({ origin: "null", "sec-fetch-site": "cross-site" })), false);
  assert.equal(sameOriginRequest(post({ origin: "null", "sec-fetch-site": "same-site" })), false);
  assert.equal(sameOriginRequest(post({})), false);
});
