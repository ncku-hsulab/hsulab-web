import assert from "node:assert/strict";
import { test } from "node:test";
import { isAllowedContentHref } from "../src/features/rich-text/lib/content-links.ts";
import { sanitizeRichHtml } from "../src/features/rich-text/server/rich-content.server.ts";

test("rich content preserves editorial markup but removes active content and unsafe links", () => {
  const { html, text } = sanitizeRichHtml(
    '<h2>Research</h2><p><strong>Findings</strong> <a href="javascript:alert(1)">unsafe</a> <a href="/publications">papers</a><img src=x onerror="alert(1)"><iframe src="https://example.org"></iframe></p>',
  );
  assert.match(html, /<h2>Research<\/h2>/);
  assert.match(html, /<strong>Findings<\/strong>/);
  assert.match(html, /href="\/publications"/);
  assert.doesNotMatch(html, /javascript:|iframe|onerror|<img/);
  assert.equal(text, "Research Findings unsafe papers");
  assert.throws(() => sanitizeRichHtml("<script>alert(1)</script>"));
  assert.throws(() => sanitizeRichHtml(`<p>${"x".repeat(20_001)}</p>`));
});

test("rich content does not mistake browser-escaped URLs for internal links", () => {
  const { html } = sanitizeRichHtml(
    '<p><a href="/\\evil.test">external disguise</a> <a href="/papers">internal</a></p>',
  );
  assert.match(html, /<a>external disguise<\/a>/);
  assert.match(html, /<a href="\/papers">internal<\/a>/);
  assert.equal(isAllowedContentHref("/\\evil.test"), false);
  assert.equal(isAllowedContentHref("/papers"), true);
  assert.equal(isAllowedContentHref("https://example.org/paper"), true);
});

test("headings get generated anchors and an outline; author ids never survive", async () => {
  const { anchorHeadings, sanitizeRichHtml } =
    await import("../src/features/rich-text/server/rich-content.server.ts");
  const clean = sanitizeRichHtml(
    '<h2 id="evil">Background</h2><p>x</p><h3>Data</h3><h4>skip</h4><h2>  </h2><h2>Results</h2>',
  ).html;
  const { html, outline } = anchorHeadings(clean);
  assert.deepEqual(outline, [
    { id: "section-1", text: "Background", level: 2 },
    { id: "section-2", text: "Data", level: 3 },
    { id: "section-3", text: "Results", level: 2 },
  ]);
  assert.doesNotMatch(html, /id="evil"/);
  assert.match(html, /<h2 id="section-1">Background<\/h2>/);
});
