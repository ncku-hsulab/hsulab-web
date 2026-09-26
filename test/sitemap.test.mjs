import assert from "node:assert/strict";
import { test } from "node:test";
import { publicSiteOrigin, renderSitemap } from "../src/sitemap.server.ts";

test("sitemap emits absolute, escaped, same-origin URLs", () => {
  const origin = publicSiteOrigin("https://www.hsulab.test");
  const xml = renderSitemap(origin, [
    { path: "/" },
    { path: "/news/a&b", updatedAt: new Date("2026-09-26T00:00:00Z") },
  ]);
  assert.match(xml, /<loc>https:\/\/www\.hsulab\.test\/news\/a&amp;b<\/loc>/);
  assert.match(xml, /<lastmod>2026-09-26T00:00:00\.000Z<\/lastmod>/);
  assert.throws(() => renderSitemap(origin, [{ path: "//evil.test/x" }]));
  assert.throws(() => publicSiteOrigin("http://www.hsulab.test"));
  assert.throws(() => publicSiteOrigin("https://www.hsulab.test/prefix"));
});
