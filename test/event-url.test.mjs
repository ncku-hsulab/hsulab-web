import assert from "node:assert/strict";
import { test } from "node:test";
import { eventUrlSchema } from "../src/features/booking/lib/event-url.ts";

test("meeting and event links accept only http and https", () => {
  for (const url of ["https://meet.google.com/abc-defg-hij", "http://10.0.0.5:8080/room", null])
    assert.equal(eventUrlSchema.safeParse(url).success, true, String(url));
  assert.equal(eventUrlSchema.safeParse(undefined).success, true);
  for (const url of [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.org/x",
    `https://example.org/${"a".repeat(2000)}`,
  ])
    assert.equal(eventUrlSchema.safeParse(url).success, false, url.slice(0, 40));
});
