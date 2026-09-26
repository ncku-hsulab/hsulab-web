import * as oidc from "openid-client";
import { getCookie, useSession } from "@tanstack/react-start/server";
import { websiteDb } from "./db.server";
import { z } from "zod";

type LoginTransaction = {
  verifier?: string;
  state?: string;
  nonce?: string;
  returnTo?: string;
  createdAt?: number;
};

type WebsiteSession = {
  issuer?: string;
  subject?: string;
  accessToken?: string;
  expiresAt?: number;
};

type Settings = {
  issuer: URL;
  origin: URL;
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
};

let discovered: Promise<oidc.Configuration> | undefined;
const verifiedUsers = new Map<string, { until: number; subject: string; roles: string[] }>();

export function isIdentityConfigured(): boolean {
  return Boolean(
    process.env.WEBSITE_OIDC_ISSUER &&
    process.env.WEBSITE_OIDC_CLIENT_ID &&
    process.env.WEBSITE_OIDC_CLIENT_SECRET &&
    process.env.WEBSITE_PUBLIC_ORIGIN &&
    process.env.WEBSITE_SESSION_SECRET,
  );
}

function settings(): Settings {
  if (!isIdentityConfigured()) throw new Error("Website OIDC is not configured");
  const issuer = new URL(process.env.WEBSITE_OIDC_ISSUER!);
  const origin = new URL(process.env.WEBSITE_PUBLIC_ORIGIN!);
  if (issuer.href !== issuer.origin + "/" || origin.href !== origin.origin + "/")
    throw new Error("Website OIDC issuer and public origin must be origins");
  for (const url of [issuer, origin]) {
    if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname))
      throw new Error("Website OIDC requires HTTPS outside loopback");
  }
  const sessionSecret = process.env.WEBSITE_SESSION_SECRET!;
  const clientSecret = process.env.WEBSITE_OIDC_CLIENT_SECRET!;
  if (sessionSecret.length < 32 || clientSecret.length < 32)
    throw new Error("Website OIDC secrets must be at least 32 characters");
  return {
    issuer,
    origin,
    clientId: process.env.WEBSITE_OIDC_CLIENT_ID!,
    clientSecret,
    sessionSecret,
  };
}

async function provider(config: Settings): Promise<oidc.Configuration> {
  discovered ??= oidc
    .discovery(
      config.issuer,
      config.clientId,
      {
        client_secret: config.clientSecret,
        token_endpoint_auth_method: "client_secret_basic",
      },
      oidc.ClientSecretBasic(config.clientSecret),
      {
        timeout: 5,
        ...(config.issuer.protocol === "http:" ? { execute: [oidc.allowInsecureRequests] } : {}),
      },
    )
    .catch((error: unknown) => {
      discovered = undefined;
      throw error;
    });
  return discovered;
}

function cookieName(config: Settings, part: "tx" | "session"): string {
  return config.origin.protocol === "https:"
    ? `__Host-hsulab_website_${part}`
    : `hsulab_website_${part}_dev`;
}

export function loginTransaction(config: Settings) {
  return useSession<LoginTransaction>({
    name: cookieName(config, "tx"),
    password: config.sessionSecret,
    cookie: {
      httpOnly: true,
      secure: config.origin.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    },
  });
}

function websiteSession(config: Settings) {
  return useSession<WebsiteSession>({
    name: cookieName(config, "session"),
    password: config.sessionSecret,
    cookie: {
      httpOnly: true,
      secure: config.origin.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 300,
    },
  });
}

export function safeReturnPath(path: string | null): string {
  if (
    !path ||
    path.length > 2048 ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    /[\\\p{Cc}]/u.test(path)
  )
    return "/workspace";
  return path;
}

export async function beginLogin(returnPath: string | null): Promise<URL> {
  const config = settings();
  const client = await provider(config);
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const tx = await loginTransaction(config);
  await tx.update({
    verifier,
    state,
    nonce,
    returnTo: safeReturnPath(returnPath),
    createdAt: Date.now(),
  });
  return oidc.buildAuthorizationUrl(client, {
    redirect_uri: `${config.origin.origin}/auth/callback`,
    response_type: "code",
    scope: "openid profile email roles",
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    state,
    nonce,
  });
}

export async function completeLogin(callbackUrl: URL): Promise<string> {
  const config = settings();
  if (callbackUrl.origin !== config.origin.origin || callbackUrl.pathname !== "/auth/callback")
    throw new Error("Invalid callback origin");
  const tx = await loginTransaction(config);
  const { verifier, state, nonce, returnTo, createdAt } = tx.data;
  await tx.clear();
  if (!verifier || !state || !nonce || !createdAt || Date.now() - createdAt > 600_000)
    throw new Error("Missing or expired login transaction");
  const tokens = await oidc.authorizationCodeGrant(await provider(config), callbackUrl, {
    pkceCodeVerifier: verifier,
    expectedState: state,
    expectedNonce: nonce,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  if (!claims?.sub || claims.iss !== config.issuer.origin || !tokens.access_token)
    throw new Error("Invalid OIDC identity");
  const info = await oidc.fetchUserInfo(await provider(config), tokens.access_token, claims.sub);
  if (info.email_verified !== true || !allowedRoles(info.hsulab_roles))
    throw new Error("Website access not granted");
  const session = await websiteSession(config);
  await session.update({
    issuer: config.issuer.origin,
    subject: claims.sub,
    accessToken: tokens.access_token,
    expiresAt: Math.min(claims.exp * 1000, Date.now() + 300_000),
  });
  return safeReturnPath(returnTo ?? null);
}

function allowedRoles(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((role) => typeof role === "string") &&
    (value.includes("member") || value.includes("admin"))
  );
}

export function isRejectedUserInfoCredential(error: unknown): boolean {
  return error instanceof oidc.WWWAuthenticateChallengeError && error.status === 401;
}

export async function currentIdentity() {
  if (!isIdentityConfigured()) return null;
  const config = settings();
  if (!getCookie(cookieName(config, "session"))) return null;
  const session = await websiteSession(config);
  const { issuer, subject, accessToken, expiresAt } = session.data;
  if (
    issuer !== config.issuer.origin ||
    !subject ||
    !accessToken ||
    !expiresAt ||
    expiresAt <= Date.now()
  )
    return null;
  let checked = verifiedUsers.get(accessToken);
  if (!checked || checked.until <= Date.now()) {
    let info: Awaited<ReturnType<typeof oidc.fetchUserInfo>>;
    try {
      info = await oidc.fetchUserInfo(await provider(config), accessToken, subject);
    } catch (error) {
      if (isRejectedUserInfoCredential(error)) {
        verifiedUsers.delete(accessToken);
        await session.clear();
        return null;
      }
      return { state: "unavailable" as const };
    }
    if (info.email_verified !== true || !allowedRoles(info.hsulab_roles)) {
      await session.clear();
      return null;
    }
    checked = { subject, roles: info.hsulab_roles, until: Date.now() + 60_000 };
    if (verifiedUsers.size >= 1000) verifiedUsers.clear();
    verifiedUsers.set(accessToken, checked);
  }
  if (checked.subject !== subject) return null;
  try {
    const member = await websiteDb().member.findUnique({
      where: { centralIssuer_centralSubject: { centralIssuer: issuer, centralSubject: subject } },
      select: { id: true, displayName: true, title: true },
    });
    return { state: "authenticated" as const, subject, issuer, roles: checked.roles, member };
  } catch {
    return { state: "unavailable" as const };
  }
}

// Public navigation reads only this site's short-lived cookie. It must never
// depend on Portal or the member database to render public pages.
export async function hasWebsiteSession(): Promise<boolean> {
  if (!isIdentityConfigured()) return false;
  try {
    const config = settings();
    if (!getCookie(cookieName(config, "session"))) return false;
    const session = await websiteSession(config);
    return (
      session.data.issuer === config.issuer.origin &&
      Boolean(session.data.subject && session.data.accessToken) &&
      Boolean(session.data.expiresAt && session.data.expiresAt > Date.now())
    );
  } catch {
    return false;
  }
}

export async function endSession(): Promise<void> {
  if (!isIdentityConfigured()) return;
  const config = settings();
  const session = await websiteSession(config);
  if (session.data.accessToken) verifiedUsers.delete(session.data.accessToken);
  await session.clear();
}

const directorySchema = z.object({
  items: z
    .array(
      z.object({
        subject: z.uuid(),
        displayName: z.string(),
        username: z.string(),
        email: z.email(),
      }),
    )
    .max(20),
});
export async function fetchCentralAccounts(filter: { query: string } | { subject: string }) {
  const config = settings();
  const session = await websiteSession(config);
  if (!session.data.accessToken || !session.data.expiresAt || session.data.expiresAt <= Date.now())
    throw new Error("Expired session");
  const url = new URL("/api/v1/member-directory", config.issuer);
  for (const [key, value] of Object.entries(filter)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${session.data.accessToken}` },
    signal: AbortSignal.timeout(5000),
    redirect: "error",
  });
  if (!response.ok) throw new Error("Directory unavailable");
  return directorySchema.parse(await response.json()).items;
}
