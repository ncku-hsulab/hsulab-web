import assert from "node:assert/strict";
import { test } from "node:test";
import { jsonLd } from "../src/features/site/lib/structured-data.ts";

test("JSON-LD keeps user text as data without closing its script element", () => {
  const title = '</script><img src=x onerror="alert(1)">';
  const encoded = jsonLd({ "@type": "BlogPosting", headline: title });
  assert.ok(!encoded.includes("<"));
  assert.equal(JSON.parse(encoded).headline, title);
});
