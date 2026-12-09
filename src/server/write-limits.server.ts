import { createHash } from "node:crypto";
import { FixedWindowLimiter } from "@/server/rate-limit.server";

/**
 * Rate limits for every state-changing entry point: POST server functions (src/start.ts,
 * writeRateLimit) and the server routes in `routeLimits`. Normal use and the CLI must never
 * reach the loose limits; only sign-in, mail and push are strict. test/write-limits.test.mjs
 * enumerates the entry points and fails when one is not covered.
 */

export type Bucket = "write" | "mail" | "push" | "signIn";

const limiters: Record<Bucket, FixedWindowLimiter> = {
  /** Every other write, per signed-in browser (else per address): 10 a second, sustained. */
  write: new FixedWindowLimiter(600, 60_000),
  /** Writes that mail someone outside the caller's own account. */
  mail: new FixedWindowLimiter(30, 10 * 60_000),
  /** Writes that send a push notification. */
  push: new FixedWindowLimiter(10, 10 * 60_000),
  /** Starting or finishing a Portal sign-in, per address (a lab NAT is one address). */
  signIn: new FixedWindowLimiter(120, 60_000),
};

/** All writes of one address together, whatever their session: bounds rotating cookies. */
const perAddress = new FixedWindowLimiter(6_000, 60_000);

/** POST server functions with a strict bucket, by their variable name. Every other one is `write`. */
export const strictServerFunctions: Readonly<Record<string, Exclude<Bucket, "write" | "signIn">>> =
  {
    requestBookingFn: "mail",
    inviteToBookingFn: "mail",
    sendTestPushFn: "push",
  };

/**
 * Server routes with a state-changing handler, by path. `own` routes count against a limiter of
 * their own: /api/v1 per operation (apiQuotas in features/api), push actions per address
 * (act.server).
 */
export const routeLimits: Readonly<Record<string, Bucket | "own">> = {
  "/auth/login": "signIn",
  "/auth/callback": "signIn",
  "/auth/logout": "write",
  "/api/notifications/act": "own",
  "/api/v1/$": "own",
};

const sessionCookies = ["__Host-hsulab_website_session", "hsulab_website_session_dev"];

/**
 * The caller a write counts against: the signed-in browser's session cookie (hashed, never kept
 * as is) or else the client address.
 */
export function callerKey(
  cookies: (name: string) => string | undefined,
  address: string | undefined,
) {
  for (const name of sessionCookies) {
    const value = cookies(name);
    if (value) return `s:${createHash("sha256").update(value).digest("base64url").slice(0, 22)}`;
  }
  return `a:${address || "unknown"}`;
}

/** Counts one write. Returns 0 when allowed, otherwise the seconds until it may be retried. */
export function takeWrite(
  bucket: Bucket,
  caller: string,
  address: string | undefined,
  now = Date.now(),
) {
  const own = limiters[bucket].take(`${bucket}\n${caller}`, now);
  const shared = perAddress.take(address || "unknown", now);
  return Math.max(own, shared);
}

/**
 * The bucket of one server-route request, or null when this middleware does not count it: reads,
 * other paths, and `own` routes. Sign-in counts its GET requests too (they start and finish it).
 */
export function routeBucket(pathname: string, method: string): Bucket | null {
  const limit = routeLimits[pathname];
  if (!limit || limit === "own") return null;
  if (limit === "signIn") return "signIn";
  return method === "GET" || method === "HEAD" || method === "OPTIONS" ? null : limit;
}

export function serverFunctionBucket(name: string): Bucket {
  return strictServerFunctions[name] ?? "write";
}

/** Test helper: forget every count. */
export function resetWriteLimits() {
  for (const limiter of Object.values(limiters)) limiter.reset();
  perAddress.reset();
}
