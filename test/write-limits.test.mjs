import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import {
  callerKey,
  resetWriteLimits,
  routeBucket,
  routeLimits,
  serverFunctionBucket,
  strictServerFunctions,
  takeWrite,
} from "../src/server/write-limits.server.ts";
import { operations } from "../src/features/api/lib/contract.ts";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");

function files(dir) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

const serverFunctions = files("src").flatMap((file) =>
  [
    ...read(file).matchAll(/export const (\w+) = createServerFn\(\{ method: "(GET|POST)" \}\)/g),
  ].map(([, name, method]) => ({ file, name, method })),
);

test("every server function is found, and only these two forms exist", () => {
  const all = files("src").reduce(
    (n, file) => n + (read(file).match(/= createServerFn\(/g)?.length ?? 0),
    0,
  );
  assert.equal(serverFunctions.length, all, "a server function is declared in another form");
  assert.ok(serverFunctions.filter((fn) => fn.method === "POST").length >= 40);
});

test("every POST server function passes through the write limit", () => {
  const start = read("src/start.ts");
  assert.match(start, /functionMiddleware: \[stableFunctionErrors, writeRateLimit,/);
  assert.match(start, /if \(method === "POST"\)/);
  const names = new Set();
  for (const fn of serverFunctions.filter((f) => f.method === "POST")) {
    names.add(fn.name);
    const bucket = serverFunctionBucket(fn.name);
    assert.ok(["write", "mail", "push"].includes(bucket), `${fn.file}: ${fn.name}`);
    // Anything that sends or invites reaches other people: it must be classified as strict.
    if (/^(send|invite|request)/.test(fn.name))
      assert.notEqual(
        bucket,
        "write",
        `${fn.file}: ${fn.name} mails or pushes; add it to strictServerFunctions`,
      );
  }
  for (const name of Object.keys(strictServerFunctions))
    assert.ok(
      names.has(name),
      `strictServerFunctions names ${name}, which is not a POST server function`,
    );
});

test("GET server functions only read (a GET would skip the write limit)", () => {
  for (const fn of serverFunctions.filter((f) => f.method === "GET"))
    assert.match(
      fn.name,
      /^(get|list|find)[A-Z]/,
      `${fn.file}: ${fn.name} looks like a write over GET`,
    );
});

test("every state-changing server route is limited", () => {
  const routes = files("src/routes").flatMap((file) => {
    const source = read(file);
    if (!/server:\s*\{/.test(source)) return [];
    const path = source.match(/createFileRoute\("([^"]+)"\)/)?.[1];
    assert.ok(path, `${file}: no route path`);
    const handlers = [...source.matchAll(/^\s+(GET|HEAD|POST|PUT|PATCH|DELETE|ANY):/gm)].map(
      ([, method]) => method,
    );
    return [{ file: relative(root, join(root, file)), path, handlers }];
  });
  assert.ok(routes.length > 5);
  for (const route of routes) {
    const writes = route.handlers.some((method) => method !== "GET" && method !== "HEAD");
    // Sign-in starts and finishes with GET requests.
    if (writes || route.path.startsWith("/auth/"))
      assert.ok(route.path in routeLimits, `${route.file}: ${route.path} is not in routeLimits`);
  }
  assert.match(
    read("src/start.ts"),
    /requestMiddleware: \[documentPolicy, csrfMiddleware, routeWriteLimit\]/,
  );
});

test("routes with their own limiter really count", () => {
  // /api/v1: every operation that changes state has a per-subject quota.
  for (const [id, operation] of Object.entries(operations))
    if (operation.method !== "get") assert.ok(operation.quota, `${id} has no quota`);
  assert.match(read("src/features/api/server/dispatch.server.ts"), /quota\(operation, identity\);/);
  // Push actions: per address, before anything else.
  assert.match(
    read("src/features/notifications/server/act.server.ts"),
    /performAction\(input: unknown, client: string\)[^{]*\{\n\s+if \(pushActionLimit\.take\(client\)\)/,
  );
});

test("normal use stays far below the loose limit; mail, push and sign-in are strict", () => {
  resetWriteLimits();
  const now = 1_800_000_000_000;
  const member = callerKey(
    (name) => (name === "__Host-hsulab_website_session" ? "cookie" : undefined),
    "192.0.2.1",
  );
  assert.ok(member.startsWith("s:") && !member.includes("cookie"));
  for (let i = 0; i < 600; i++) assert.equal(takeWrite("write", member, "192.0.2.1", now), 0);
  assert.ok(takeWrite("write", member, "192.0.2.1", now) > 0);
  // Another member behind the same lab address is not affected.
  const other = callerKey(
    (name) => (name === "hsulab_website_session_dev" ? "other" : undefined),
    "192.0.2.1",
  );
  assert.equal(takeWrite("write", other, "192.0.2.1", now), 0);

  for (let i = 0; i < 30; i++) assert.equal(takeWrite("mail", member, "192.0.2.1", now), 0);
  assert.ok(takeWrite("mail", member, "192.0.2.1", now) > 0);
  for (let i = 0; i < 10; i++) assert.equal(takeWrite("push", member, "192.0.2.1", now), 0);
  assert.ok(takeWrite("push", member, "192.0.2.1", now) > 0);

  const visitor = callerKey(() => undefined, "198.51.100.9");
  assert.equal(visitor, "a:198.51.100.9");
  for (let i = 0; i < 120; i++) assert.equal(takeWrite("signIn", visitor, "198.51.100.9", now), 0);
  assert.ok(takeWrite("signIn", visitor, "198.51.100.9", now) > 0);
  // The window ends.
  assert.equal(takeWrite("signIn", visitor, "198.51.100.9", now + 60_000), 0);

  assert.equal(routeBucket("/auth/login", "GET"), "signIn");
  assert.equal(routeBucket("/auth/logout", "POST"), "write");
  assert.equal(routeBucket("/auth/logout", "GET"), null);
  assert.equal(routeBucket("/api/v1/$", "POST"), null);
  resetWriteLimits();
});
