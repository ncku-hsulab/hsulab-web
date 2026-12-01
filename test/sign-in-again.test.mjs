import assert from "node:assert/strict";
import test from "node:test";
import { createSignInAgain, signInAgainUrl } from "../src/features/auth/lib/sign-in-again.ts";
import {
  requireMember,
  requireSessionLevel,
  requireSessionMember,
} from "../src/features/auth/server/permissions.server.ts";

const refuse = (code) => Object.assign(new Error(code), { code });
const refused = (code) => (error) => error.code === code;
const identity = (roles, member = { id: "member-1" }) => ({
  state: "authenticated",
  issuer: "https://portal.invalid",
  subject: "subject-1",
  roles,
  member,
});

test("editors tell an ended session apart from a lost permission", () => {
  assert.throws(() => requireSessionMember(null, refuse), refused("SIGNED_OUT"));
  assert.throws(
    () => requireSessionMember({ state: "unavailable" }, refuse),
    refused("UNAVAILABLE"),
  );
  assert.throws(() => requireSessionMember(identity([]), refuse), refused("FORBIDDEN"));
  assert.throws(
    () => requireSessionMember(identity(["member"], null), refuse),
    refused("FORBIDDEN"),
  );
  assert.throws(
    () => requireSessionLevel(identity(["member"]), "editor", refuse),
    refused("FORBIDDEN"),
  );
  assert.equal(requireSessionMember(identity(["member"]), refuse).actorMemberId, "member-1");
  // Callers without a sign-in-again path keep the single refusal.
  assert.throws(() => requireMember(null, refuse), refused("FORBIDDEN"));
});

/** A sign-in window that the test answers by hand. */
function fakeWindow({ blocked = false } = {}) {
  const opened = [];
  const watchers = [];
  return {
    opened,
    watchers,
    deps: {
      attempt: () => `nonce-${opened.length + 1}-abcdefghijklmnopqrstu`,
      open: (url) => {
        opened.push(url);
        return blocked ? null : { closed: false };
      },
      watch: (watcher) => {
        const entry = { ...watcher, stopped: false };
        watchers.push(entry);
        return () => {
          entry.stopped = true;
        };
      },
    },
  };
}

test("signing in again runs the interrupted save once, after the window reports back", () => {
  const states = [];
  const win = fakeWindow();
  const flow = createSignInAgain((state) => states.push(state), win.deps);
  let saves = 0;
  flow.require(() => saves++);
  assert.equal(flow.state, "needed");
  flow.signIn();
  assert.equal(flow.state, "waiting");
  assert.equal(win.opened[0], signInAgainUrl("nonce-1-abcdefghijklmnopqrstu"));
  assert.match(win.opened[0], /^\/auth\/login\?returnTo=%2Fworkspace&popup=nonce-1-/);
  assert.equal(saves, 0);
  win.watchers[0].onResult(new URLSearchParams("signed_in=1"));
  assert.equal(saves, 1);
  assert.equal(flow.state, "idle");
  // A second report does nothing more.
  win.watchers[0].onResult(new URLSearchParams("signed_in=1"));
  assert.equal(saves, 1);
  assert.deepEqual(states, ["needed", "waiting", "idle"]);
});

test("the latest interrupted action wins, and closing the window offers the button again", () => {
  const win = fakeWindow();
  const flow = createSignInAgain(() => undefined, win.deps);
  const ran = [];
  flow.require(() => ran.push("autosave"));
  flow.require(() => ran.push("publish"));
  flow.signIn();
  win.watchers[0].onClosed();
  assert.equal(flow.state, "needed");
  // A new attempt stops listening to the old window.
  flow.signIn();
  assert.equal(win.watchers[0].stopped, true);
  win.watchers[1].onResult(new URLSearchParams());
  assert.deepEqual(ran, ["publish"]);
});

test("a refused window is reported, and the button tries again", () => {
  const win = fakeWindow({ blocked: true });
  const flow = createSignInAgain(() => undefined, win.deps);
  flow.require(() => undefined);
  flow.signIn();
  assert.equal(flow.state, "blocked");
  assert.equal(win.watchers.length, 0);
  flow.signIn();
  assert.equal(win.opened.length, 2);
});

test("leaving the editor stops listening and forgets the retry", () => {
  const win = fakeWindow();
  const flow = createSignInAgain(() => undefined, win.deps);
  let saves = 0;
  flow.require(() => saves++);
  flow.signIn();
  flow.dispose();
  assert.equal(win.watchers[0].stopped, true);
  assert.equal(saves, 0);
});
