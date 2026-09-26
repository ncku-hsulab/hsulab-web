import assert from "node:assert/strict";
import { test } from "node:test";
import { isAllowedContentHref } from "../src/content-links.ts";
import { sanitizeRichHtml } from "../src/rich-content.server.ts";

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
