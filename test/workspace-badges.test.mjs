import assert from "node:assert/strict";
import { after, test } from "node:test";
import { registerHooks } from "node:module";
import { JSDOM } from "jsdom";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";

const state = { identity: null, queries: [], headers: {}, read: async () => null };
const key = Symbol.for("workspace-badges-test");
globalThis[key] = state;
const shared = 'const s = globalThis[Symbol.for("workspace-badges-test")];';
const stubs = {
  "@tanstack/react-start": "export const createServerFn = () => ({ handler: f => f });",
  "@tanstack/react-start/server": `${shared} export const setResponseHeader = (k,v) => s.headers[k] = v;`,
  "@/features/auth/server/identity.server": `${shared} export const currentIdentity = async () => s.identity;`,
  "@/server/db.server": `${shared} export const websiteDb = () => Object.fromEntries(['bookingParticipant','notification','post','customPage'].map(table => [table, { count: async query => {s.queries.push({table,query}); return table === 'bookingParticipant' ? 2 : table === 'notification' ? 4 : 1;} }]));`,
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      (context.parentURL?.includes("/features/workspace/server/") ||
        context.parentURL?.includes("/features/notifications/server/inbox.server")) &&
      specifier in stubs
    )
      return { url: `badge-test:${specifier}`, shortCircuit: true };
    if (
      context.parentURL?.endsWith("/use-workspace-badges.ts") &&
      specifier.endsWith("/workspace-badges.functions")
    )
      return { url: "badge-test:read", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "badge-test:read")
      return {
        format: "module",
        source: `${shared} export const getWorkspaceBadges = () => s.read();`,
        shortCircuit: true,
      };
    if (url.startsWith("badge-test:"))
      return { format: "module", source: stubs[url.slice(11)], shortCircuit: true };
    return next(url, context);
  },
});
const { getWorkspaceBadges } =
  await import("../src/features/workspace/server/workspace-badges.functions.ts");
const { useWorkspaceBadges } =
  await import("../src/features/workspace/hooks/use-workspace-badges.ts");
const { notifyWorkspaceBadgesChanged } =
  await import("../src/features/workspace/lib/badge-events.ts");
after(() => {
  hooks.deregister();
  delete globalThis[key];
});

test("counts require a linked session and only administrators read content counts", async () => {
  assert.equal(await getWorkspaceBadges(), null);
  state.identity = { state: "unavailable" };
  await assert.rejects(getWorkspaceBadges(), /counts unavailable/);
  state.identity = { state: "authenticated", member: null, roles: ["admin"] };
  assert.equal(await getWorkspaceBadges(), null);
  assert.equal(state.queries.length, 0);
  state.identity = { state: "authenticated", member: { id: "viewer" }, roles: [] };
  assert.deepEqual(await getWorkspaceBadges(), { pending: 2, unread: 4, drafts: 0 });
  assert.equal(state.queries.length, 2);
  assert.equal(state.queries[0].query.where.memberId, "viewer");
  // The inbox's unread count rides along with the same poll.
  assert.equal(state.queries[1].table, "notification");
  assert.equal(state.queries[1].query.where.recipientId, "viewer");
  assert.equal(state.queries[1].query.where.readAt, null);
  state.identity.roles = ["admin"];
  assert.deepEqual(await getWorkspaceBadges(), { pending: 2, unread: 4, drafts: 3 });
  assert.deepEqual(
    state.queries.slice(4).map((x) => x.query.where.status),
    ["DRAFT", "DRAFT", "DRAFT"],
  );
  assert.equal(state.headers["Cache-Control"], "private, no-store");
});

test("badges refresh quietly on mutations, polling and focus, coalesce reads, and clean up", async () => {
  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const globals = ["window", "document", "Event", "IS_REACT_ACT_ENVIRONMENT"];
  const previous = globals.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const k of globals)
    Object.defineProperty(globalThis, k, {
      configurable: true,
      value: k === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[k],
    });
  let poll;
  let cleared = false;
  dom.window.setInterval = (callback, ms) => {
    assert.equal(ms, 15000);
    poll = callback;
    return 7;
  };
  dom.window.clearInterval = (id) => {
    assert.equal(id, 7);
    cleared = true;
  };
  const root = createRoot(document.getElementById("root"));
  const initial = { pending: 2, drafts: 1 };
  let calls = 0;
  let response = { pending: 0, drafts: 0 };
  state.read = async () => {
    calls++;
    return response;
  };
  function Probe() {
    const badges = useWorkspaceBadges(initial);
    return createElement("output", null, `${badges.pending}:${badges.drafts}`);
  }
  const shown = () => document.querySelector("output").textContent;
  try {
    await act(async () => root.render(createElement(Probe)));
    assert.equal(shown(), "2:1");
    assert.equal(calls, 0); // Hydration reuses the loader snapshot.
    await act(async () => notifyWorkspaceBadgesChanged());
    assert.equal(shown(), "0:0");
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => poll());
    assert.equal(calls, 1);
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    response = { pending: 3, drafts: 4 };
    await act(async () => window.dispatchEvent(new Event("focus")));
    assert.equal(shown(), "3:4");
    state.read = async () => {
      throw new Error("offline");
    };
    await act(async () => poll());
    assert.equal(shown(), "3:4");
    let resolve;
    let reads = 0;
    state.read = () => {
      reads++;
      return new Promise((r) => {
        resolve = r;
      });
    };
    await act(async () => {
      notifyWorkspaceBadgesChanged();
      notifyWorkspaceBadgesChanged();
    });
    assert.equal(reads, 1);
    state.read = async () => ({ pending: 1, drafts: 2 });
    await act(async () => resolve({ pending: 9, drafts: 9 }));
    assert.equal(shown(), "1:2"); // A change arriving during a read is not lost.
    state.read = async () => null;
    await act(async () => poll());
    assert.equal(shown(), "0:0"); // No stale private counts after losing the session.
    await act(async () => root.unmount());
    assert.equal(cleared, true);
    state.read = async () => {
      assert.fail("listener leaked after unmount");
    };
    notifyWorkspaceBadgesChanged();
    window.dispatchEvent(new Event("focus"));
  } finally {
    dom.window.close();
    for (const [k, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, k, descriptor);
      else delete globalThis[k];
    }
  }
});
