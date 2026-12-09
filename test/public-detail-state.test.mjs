import assert from "node:assert/strict";
import { test } from "node:test";
import { pageReadState } from "../src/features/content/lib/page-read-state.ts";

const publicPage = { visibility: "PUBLIC", slug: "about" };
const internalPage = { visibility: "INTERNAL", slug: "handbook" };

test("an anonymous visitor gets the same answer for a missing page as for an internal one", () => {
  assert.deepEqual(pageReadState(null, "anonymous"), { state: "login" });
  assert.deepEqual(pageReadState(internalPage, "anonymous"), { state: "login" });
});

test("an anonymous visitor reads a public page", () => {
  assert.deepEqual(pageReadState(publicPage, "anonymous"), { state: "ready", item: publicPage });
});

test("a failing identity service does not reveal an internal page", () => {
  assert.deepEqual(pageReadState(internalPage, "unavailable"), { state: "unavailable" });
  assert.deepEqual(pageReadState(null, "unavailable"), { state: "not-found" });
});

test("a signed-in visitor without a website role does not see an internal page", () => {
  assert.deepEqual(pageReadState(internalPage, "no-role"), { state: "not-found" });
  assert.deepEqual(pageReadState(null, "no-role"), { state: "not-found" });
});

test("a signed-in visitor with a role reads an internal page, and a missing page is not found", () => {
  assert.deepEqual(pageReadState(internalPage, "signed-in"), {
    state: "ready",
    item: internalPage,
  });
  assert.deepEqual(pageReadState(null, "signed-in"), { state: "not-found" });
});
