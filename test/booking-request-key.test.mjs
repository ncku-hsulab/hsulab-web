import assert from "node:assert/strict";
import { test } from "node:test";
import { nextBookingRequestKey } from "../src/features/booking/lib/booking-request-key.ts";

test("unchanged booking retries reuse their idempotency key", () => {
  const first = nextBookingRequestKey(null, "member-a:time-a");
  assert.equal(nextBookingRequestKey(first, "member-a:time-a"), first);
  const changed = nextBookingRequestKey(first, "member-a:time-b");
  assert.notEqual(changed.key, first.key);
  assert.equal(nextBookingRequestKey(changed, "member-a:time-b"), changed);
});
