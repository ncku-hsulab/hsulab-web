import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, isIosSafari } from "../src/features/workspace/lib/install.ts";

test("the install guide starts on the visitor's platform, including iPadOS desktop agents", () => {
  assert.equal(installPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5), "ios");
  assert.equal(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), "ios");
  assert.equal(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), "other");
  assert.equal(installPlatform("Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5), "android");
});

test("the settings guide knows Safari's toolbar from other iOS browsers", () => {
  assert.equal(
    isIosSafari("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1"),
    true,
  );
  assert.equal(
    isIosSafari("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/131.0 Safari/604.1"),
    false,
  );
});
