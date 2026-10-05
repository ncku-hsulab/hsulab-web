import assert from "node:assert/strict";
import { test } from "node:test";
import {
  installDismissedKey,
  installPlatform,
  readInstallDismissed,
  writeInstallDismissed,
} from "../src/features/workspace/lib/install.ts";

test("the install guide starts on the visitor's platform, including iPadOS desktop agents", () => {
  assert.equal(installPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5), "ios");
  assert.equal(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), "ios");
  assert.equal(installPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), "other");
  assert.equal(installPlatform("Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5), "android");
});

test("skipping the install prompt is remembered, and blocked storage never throws", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (k, v) => values.set(k, v),
  };
  assert.equal(readInstallDismissed(storage), false);
  writeInstallDismissed(storage);
  assert.equal(values.get(installDismissedKey), "dismissed");
  assert.equal(readInstallDismissed(storage), true);
  const blocked = {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("SecurityError");
    },
  };
  assert.equal(readInstallDismissed(blocked), false);
  assert.doesNotThrow(() => writeInstallDismissed(blocked));
});
