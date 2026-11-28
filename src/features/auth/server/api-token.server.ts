import { createHash } from "node:crypto";
import {
  identityIssuer,
  introspectAccessToken,
  isIdentityConfigured,
  memberIdentity,
  recordVerifiedAccount,
  type VerifiedAccount,
} from "./identity.server";
import type { Identity } from "./permissions.server";

/**
 * Bearer identities for the versioned HTTP API (`/api/v1`). Portal issues opaque access
 * tokens for the website's API resource; this site introspects them with its confidential
 * client and builds the same `Identity` that a cookie session yields, so every API call goes
 * through the same server-side permission checks. Cookies play no part here.
 */

/** Positive introspection answers are reused for at most this long (and never past `exp`). */
const CACHE_MS = 60_000;
const verified = new Map<
  string,
  { until: number; issuer: string; subject: string; account: VerifiedAccount }
>();

/** RFC 6750 b64token, bounded. */
const tokenPattern = /^[A-Za-z0-9\-._~+/]{16,4096}=*$/;

export type BearerResult =
  | { state: "ok"; identity: Identity }
  | { state: "invalid" }
  | { state: "rate_limited" }
  | { state: "unavailable" };

/**
 * The resource indicator Portal puts in `aud` for tokens meant for this API, or null when
 * the API is not enabled. HTTPS outside loopback.
 */
export function websiteApiResource(): string | null {
  const value = process.env.WEBSITE_API_RESOURCE?.trim();
  if (!value) return null;
  const url = URL.parse(value);
  if (!url || url.username || url.password || url.search || url.hash) return null;
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    return null;
  return value;
}

/** The token from `Authorization: Bearer <token>`, or null when the header is absent. */
export function bearerToken(header: string | null): string | null | "malformed" {
  if (header === null) return null;
  const match = /^Bearer +(\S+) *$/i.exec(header);
  if (!match || !tokenPattern.test(match[1])) return "malformed";
  return match[1];
}

function audienceMatches(aud: unknown, resource: string) {
  if (typeof aud === "string") return aud === resource;
  return Array.isArray(aud) && aud.includes(resource);
}

const trimSlash = (value: string) => value.replace(/\/+$/, "");

/**
 * Resolves a bearer token. `mayIntrospect` is asked before each Portal round trip (cache
 * misses only), so callers can bound how many unknown tokens one client makes us check.
 */
export async function bearerIdentity(
  token: string,
  mayIntrospect: () => boolean,
): Promise<BearerResult> {
  const resource = websiteApiResource();
  if (!resource || !isIdentityConfigured()) return { state: "unavailable" };
  const key = createHash("sha256").update(token).digest("hex");
  const cached = verified.get(key);
  if (cached && cached.until > Date.now())
    return {
      state: "ok",
      identity: await memberIdentity(cached.issuer, cached.subject, cached.account),
    };
  if (cached) verified.delete(key);
  if (!mayIntrospect()) return { state: "rate_limited" };
  const observedAt = new Date(Date.now());
  let claims: Awaited<ReturnType<typeof introspectAccessToken>>;
  let issuer: string;
  try {
    issuer = identityIssuer();
    claims = await introspectAccessToken(token);
  } catch {
    return { state: "unavailable" };
  }
  const subject = typeof claims.sub === "string" ? claims.sub : "";
  if (
    claims.active !== true ||
    !audienceMatches(claims.aud, resource) ||
    typeof claims.iss !== "string" ||
    trimSlash(claims.iss) !== trimSlash(issuer) ||
    typeof claims.exp !== "number" ||
    claims.exp * 1000 <= Date.now() ||
    !subject ||
    subject.length > 255
  )
    return { state: "invalid" };
  const account = await recordVerifiedAccount(
    issuer,
    subject,
    {
      email: claims.email,
      email_verified: claims.email_verified,
      hsulab_roles: claims.hsulab_roles,
      name: claims.name,
      preferred_username: claims.preferred_username,
    },
    observedAt,
  );
  if (account === "unavailable") return { state: "unavailable" };
  // Portal vouches for the token but the account has no website access: refused, not invalid.
  if (!account) return { state: "ok", identity: null };
  if (verified.size >= 1000) verified.clear();
  verified.set(key, {
    until: Math.min(Date.now() + CACHE_MS, claims.exp * 1000),
    issuer,
    subject,
    account,
  });
  return { state: "ok", identity: await memberIdentity(issuer, subject, account) };
}
