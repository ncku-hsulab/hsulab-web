import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  actResponse,
  maxActBodyBytes,
  readLimitedText,
} from "../src/features/notifications/server/act.server.ts";

const post = (body, headers = {}) =>
  new Request("http://localhost/api/notifications/act", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
    duplex: "half",
  });

test("the per-client limit keys on the observed address, not on X-Forwarded-For", async () => {
  // An invalid body costs nothing but still counts toward the client's window.
  for (let i = 0; i < 30; i++) {
    const response = await actResponse(
      post("{}", { "x-forwarded-for": `198.51.100.${i}` }),
      "203.0.113.7",
    );
    assert.equal(response.status, 400);
  }
  const limited = await actResponse(
    post("{}", { "x-forwarded-for": "198.51.100.250" }),
    "203.0.113.7",
  );
  assert.equal(limited.status, 429, "a new forged hop does not reset the window");
  assert.equal((await actResponse(post("{}"), "203.0.113.8")).status, 400, "others are unaffected");
  const route = readFileSync(
    new URL("../src/routes/api/notifications/act.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(route, /headers\.get\("x-(forwarded-for|real-ip)"\)/i);
  assert.match(route, /actResponse\(request, getRequestIP\(\)\)/);
});

test("bodies over the limit are refused before they are buffered", async () => {
  const big = "x".repeat(maxActBodyBytes + 1);
  assert.equal((await actResponse(post(big), "203.0.113.20")).status, 413);
  assert.equal(await readLimitedText(post("{}", { "content-length": "999999" }), 1000), null);
  // No declared length: the stream is read only up to the limit, then cancelled.
  let pulled = 0;
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) {
      pulled++;
      controller.enqueue(new Uint8Array(400));
      if (pulled > 50) controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  assert.equal(await readLimitedText(post(stream), 1000), null);
  assert.ok(pulled <= 4, `read ${pulled} chunks`);
  assert.ok(cancelled);
  assert.equal(await readLimitedText(post('{"a":1}'), 1000), '{"a":1}');
});
