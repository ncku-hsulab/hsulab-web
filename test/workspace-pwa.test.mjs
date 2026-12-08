import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AUTH_CHANNEL,
  newAuthAttempt,
  openAuthWindow,
  readAuthMessage,
  reportAuthPopup,
  watchAuthPopup,
} from "../src/features/auth/lib/auth-popup.ts";
import {
  isPopupNonce,
  parseSignInSearch,
  popupLandingPath,
  signedOutPath,
  signOutReturnUri,
  workspaceSignInPath,
} from "../src/features/auth/lib/sign-in-path.ts";
import { releaseEntry, workspaceMessageUrl } from "../src/features/workspace/lib/app-update.ts";
import { authWindowMode } from "../src/lib/display-mode.ts";

const chromeMac =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const safariMac =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const iphone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const android =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const nonce = "abcdefghijklmnopqrstuvwxyz012345";
const message = (overrides = {}) => ({
  type: "hsulab:workspace-sign-in",
  nonce,
  result: "signed_in=1",
  ...overrides,
});

test("sign-in uses a popup only from installed Chromium apps", () => {
  assert.equal(authWindowMode({ standalone: false, userAgent: chromeMac }), "window");
  assert.equal(authWindowMode({ standalone: true, userAgent: chromeMac }), "popup");
  assert.equal(authWindowMode({ standalone: true, userAgent: android }), "popup");
  assert.equal(authWindowMode({ standalone: true, userAgent: safariMac }), "window");
  assert.equal(authWindowMode({ standalone: true, userAgent: iphone }), "window");
});

test("sign-in paths stay inside the workspace and carry only a safe return path", () => {
  assert.equal(
    workspaceSignInPath("/workspace/calendar"),
    "/workspace/sign-in?returnTo=%2Fworkspace%2Fcalendar",
  );
  assert.equal(workspaceSignInPath("//evil.example"), "/workspace/sign-in?returnTo=%2Fworkspace");
  assert.equal(signedOutPath, "/workspace/sign-in?returnTo=%2Fworkspace&signedOut=1");
  assert.equal(
    popupLandingPath(nonce, "https://evil.example/"),
    `/workspace/sign-in?returnTo=%2Fworkspace&done=${nonce}`,
  );
  assert.ok(isPopupNonce(nonce));
  assert.ok(!isPopupNonce("short"));
  assert.ok(!isPopupNonce(`${nonce}<script>`));
});

test("sign-out returns inside the workspace scope, with a signed-out search", () => {
  // Portal must register exactly this address for the website's client.
  assert.equal(signOutReturnUri("https://hsulab.net"), "https://hsulab.net/workspace/sign-in");
  assert.equal(signOutReturnUri("https://hsulab.net/"), "https://hsulab.net/workspace/sign-in");
  assert.ok(signOutReturnUri("https://hsulab.net").startsWith("https://hsulab.net/workspace/"));
  // Portal's redirect: the state marks the page as signed out, with no return path given.
  assert.deepEqual(parseSignInSearch({ state: "workspace-signed-out" }), {
    returnTo: "/workspace",
    signedOut: true,
  });
  // The older home-page return keeps working.
  assert.deepEqual(parseSignInSearch({ returnTo: "/workspace/calendar", signedOut: "1" }), {
    returnTo: "/workspace/calendar",
    signedOut: true,
  });
  // The URL the router writes back (signedOut=true) still reads as signed out.
  assert.deepEqual(parseSignInSearch({ signedOut: "true" }), {
    returnTo: "/workspace",
    signedOut: true,
  });
  assert.deepEqual(parseSignInSearch({ state: "something-else" }), { returnTo: "/workspace" });
  assert.deepEqual(parseSignInSearch({ returnTo: "//evil.example", done: nonce }), {
    returnTo: "/workspace",
    done: nonce,
  });
  assert.deepEqual(parseSignInSearch({ done: "short" }), { returnTo: "/workspace" });
});

test("a popup result counts only with this attempt's nonce, type and origin", () => {
  assert.equal(readAuthMessage(message(), nonce)?.get("signed_in"), "1");
  assert.equal(readAuthMessage(message(), null), null);
  assert.equal(readAuthMessage(message({ nonce: `${nonce}x` }), nonce), null);
  assert.equal(readAuthMessage(message({ type: "hsulab:auth-popup" }), nonce), null);
  assert.equal(readAuthMessage(message({ result: {} }), nonce), null);
  const origin = "https://hsulab.net";
  assert.equal(
    readAuthMessage(message(), nonce, { actual: "https://portal.hsulab.net", expected: origin }),
    null,
  );
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
  const first = newAuthAttempt(storage);
  assert.match(first, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(first, newAuthAttempt(storage));
});

test("a blocked popup opens a new tab instead, never this window", () => {
  const targets = [];
  const win = (answers) => ({
    screenX: 0,
    screenY: 0,
    outerWidth: 1000,
    outerHeight: 800,
    open: (_url, target) => {
      targets.push(target);
      return answers.shift() ?? null;
    },
  });
  const opened = { closed: false };
  assert.equal(openAuthWindow("/auth/login", win([null, opened])), opened);
  assert.deepEqual(targets, ["hsulab-auth", "_blank"]);
  assert.equal(openAuthWindow("/auth/login", win([null, null])), null);
});

test("the workspace window takes the result once and goes idle when the popup closes", async () => {
  const target = new EventTarget();
  const timers = [];
  const win = Object.assign(target, {
    location: { origin: "https://hsulab.net" },
    sessionStorage: { removeItem: () => {} },
    setInterval: (callback) => timers.push(callback),
    clearInterval: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  const popup = { closed: false };
  const results = [];
  let idle = 0;
  const stop = watchAuthPopup({
    nonce,
    popup,
    win,
    onResult: (result) => results.push(result.toString()),
    onClosed: () => idle++,
  });
  win.dispatchEvent(
    new MessageEvent("message", { data: message(), origin: "https://evil.example" }),
  );
  popup.closed = true;
  timers.forEach((callback) => callback());
  assert.equal(idle, 1);
  const channel = new BroadcastChannel(AUTH_CHANNEL);
  channel.postMessage(message());
  await new Promise((resolve) => setTimeout(resolve, 20));
  channel.close();
  stop();
  assert.deepEqual(results, ["signed_in=1"]);
});

test("the popup's last page reports through every path and closes", () => {
  const posted = [];
  let closed = false;
  const win = {
    location: { origin: "https://hsulab.net" },
    localStorage: { setItem: () => {}, removeItem: () => {} },
    opener: { postMessage: (data, origin) => posted.push([data, origin]) },
    close: () => (closed = true),
  };
  reportAuthPopup(nonce, "signed_in=1", win);
  assert.ok(closed);
  assert.deepEqual(posted, [[message(), "https://hsulab.net"]]);
  closed = false;
  reportAuthPopup("bad", "signed_in=1", win);
  assert.ok(!closed);
});

test("notification clicks move only to workspace pages; the release entry is read from the page", () => {
  assert.equal(
    workspaceMessageUrl({ type: "hsulab:navigate", url: "/workspace/calendar?d=1" }),
    "/workspace/calendar?d=1",
  );
  assert.equal(workspaceMessageUrl({ type: "hsulab:navigate", url: "/zh" }), null);
  assert.equal(
    workspaceMessageUrl({ type: "hsulab:navigate", url: "//evil.example/workspace" }),
    null,
  );
  assert.equal(workspaceMessageUrl({ type: "other", url: "/workspace" }), null);
  assert.equal(workspaceMessageUrl("/workspace"), null);
  assert.equal(
    releaseEntry(
      '<link rel="stylesheet" href="/assets/a.css"><script type="module" async="" src="/assets/index-CzgBvH-z.js"></script>',
    ),
    "/assets/index-CzgBvH-z.js",
  );
  assert.equal(releaseEntry("<p>no scripts</p>"), null);
});
