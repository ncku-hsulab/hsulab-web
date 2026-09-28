import assert from "node:assert/strict";
import { test } from "node:test";
import { publicSiteOrigin, renderSitemap } from "../src/features/site/server/sitemap.server.ts";

test("sitemap emits absolute, escaped, same-origin URLs", () => {
  const origin = publicSiteOrigin("https://www.hsulab.test");
  const xml = renderSitemap(origin, [
    { path: "/" },
    { path: "/news/a&b", updatedAt: new Date("2026-09-26T00:00:00Z") },
  ]);
  assert.match(xml, /<loc>https:\/\/www\.hsulab\.test\/news\/a&amp;b<\/loc>/);
  assert.match(xml, /<lastmod>2026-09-26T00:00:00\.000Z<\/lastmod>/);
  assert.throws(() => renderSitemap(origin, [{ path: "//evil.test/x" }]));
  const multilingual = renderSitemap(origin, [
    {
      path: "/zh/research",
      alternates: [
        { hrefLang: "zh-Hant", path: "/zh/research" },
        { hrefLang: "en", path: "/en/research" },
        { hrefLang: "x-default", path: "/research" },
      ],
    },
  ]);
  assert.match(multilingual, /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
  assert.match(
    multilingual,
    /<xhtml:link rel="alternate" hreflang="en" href="https:\/\/www\.hsulab\.test\/en\/research"\/>/,
  );
  assert.throws(() =>
    renderSitemap(origin, [{ path: "/zh", alternates: [{ hrefLang: "en", path: "//evil.test" }] }]),
  );
  assert.throws(() => publicSiteOrigin("http://www.hsulab.test"));
  assert.throws(() => publicSiteOrigin("https://www.hsulab.test/prefix"));
});
