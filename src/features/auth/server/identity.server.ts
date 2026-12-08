import * as oidc from "openid-client";
import { getCookie, useSession } from "@tanstack/react-start/server";
import { websiteDb } from "@/server/db.server";
import { z } from "zod";
import { syncNotificationEmail } from "./notification-email.server";
import { clearIdentityRevoked, markIdentityRevoked } from "./identity-status.server";
import {
  fetchDirectory,
  scheduleCentralAccountSync,
  type DirectoryFilter,
} from "./directory-sync.server";
import { notify } from "@/features/notifications/server/notify.server";
import {
  siteAdminIds,
  syncNotifyLevel,
} from "@/features/notifications/server/admin-recipients.server";
import { websiteLevel } from "@/features/auth/lib/website-level";
import { memberBoundTopic } from "@/features/members/server/membership-topics";
import { newId } from "@/server/ids.server";
import { freeSlug } from "@/server/public-slugs.server";
import { memberSlugBase } from "@/lib/public-slug";
import { safeReturnPath } from "@/features/auth/lib/return-path";
import {
  isPopupNonce,
  popupLandingPath,
  SIGNED_OUT_STATE,
  signedOutPath,
  signOutReturnUri,
} from "@/features/auth/lib/sign-in-path";

type LoginTransaction = {
  verifier?: string;
  state?: string;
  nonce?: string;
  returnTo?: string;
  /** Set when the sign-in runs in a popup from the installed workspace (see auth-popup.ts). */
  popup?: string;
  createdAt?: number;
};

type WebsiteSession = {
  issuer?: string;
  subject?: string;
  accessToken?: string;
  /** Portal refresh token; lets the server renew the 5-minute identity window silently. */
  refreshToken?: string;
  /** End of the current verified window (at most 5 minutes after the last Portal check). */
  expiresAt?: number;
};

type LoginCallbackFailureKind = "expired" | "forbidden" | "invalid" | "unavailable";

export class LoginCallbackError extends Error {
  constructor(readonly kind: LoginCallbackFailureKind) {
    super(kind);
    this.name = "LoginCallbackError";
  }
}

export function loginCallbackReason(error: unknown): "login-failed" | "forbidden" | "unavailable" {
  if (!(error instanceof LoginCallbackError)) return "unavailable";
  if (error.kind === "forbidden") return "forbidden";
  if (error.kind === "unavailable") return "unavailable";
  return "login-failed";
}

/** Browser cookie lifetime; renewal still re-checks Portal every 5 minutes. */
const SESSION_COOKIE_SECONDS = 60 * 60 * 24 * 30;
const VERIFIED_WINDOW_MS = 300_000;
/**
 * How long one UserInfo answer is reused for the same access token. Covers two 15-second
 * workspace badge polls while a Portal logout or role change still reaches this site well
 * inside the 60-second revocation target (REQUIREMENTS.md, central revocation).
 */
const VERIFIED_CACHE_MS = 30_000;
/** After Portal fails to answer UserInfo, requests wait this long (doubling) before retrying. */
const USERINFO_BACKOFF_MS = { first: 2_000, max: 30_000 };

type Settings = {
  issuer: URL;
  origin: URL;
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
};

let discovered: Promise<oidc.Configuration> | undefined;
const verifiedUsers = new Map<
  string,
  { until: number; subject: string; roles: string[]; displayName: string; email: string | null }
>();
// Shared by every session: a Portal outage is not retried by each request.
const userInfoOutage = { failures: 0, retryAt: 0 };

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
    maxAge: SESSION_COOKIE_SECONDS,
    cookie: {
      httpOnly: true,
      secure: config.origin.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_COOKIE_SECONDS,
    },
  });
}

type Session = Awaited<ReturnType<typeof websiteSession>>;
// Concurrent requests carrying the same expired cookie share one Portal refresh.
const renewals = new Map<string, Promise<oidc.TokenEndpointResponse>>();

/**
 * Renews an expired verified window with the stored refresh token. Portal re-checks the
 * central session, account and app role on every refresh, so revocation still applies.
 * Returns "renewed", "ended" (credential rejected; session cleared) or "unavailable".
 */
async function renewSession(
  config: Settings,
  session: Session,
): Promise<"renewed" | "ended" | "unavailable"> {
  const { refreshToken, subject } = session.data;
  if (!refreshToken || !subject) return "ended";
  let pending = renewals.get(refreshToken);
  if (!pending) {
    pending = (async () => oidc.refreshTokenGrant(await provider(config), refreshToken))();
    renewals.set(refreshToken, pending);
    void pending
      .catch(() => undefined)
      .finally(() => setTimeout(() => renewals.delete(refreshToken), 15_000));
  }
  let tokens: oidc.TokenEndpointResponse;
  try {
    tokens = await pending;
  } catch (error) {
    if (isRejectedRefreshCredential(error)) {
      await session.clear();
      return "ended";
    }
    return "unavailable";
  }
  if (!tokens.access_token) return "unavailable";
  const lifetime = Math.min((tokens.expires_in ?? 300) * 1000, VERIFIED_WINDOW_MS);
  await session.update({
    ...session.data,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? refreshToken,
    expiresAt: Date.now() + lifetime,
  });
  return "renewed";
}

export { safeReturnPath };

export async function beginLogin(
  returnPath: string | null,
  popup: string | null = null,
): Promise<URL> {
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
    popup: popup && isPopupNonce(popup) ? popup : undefined,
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

/**
 * Where the browser goes after a successful sign-in: the validated return path, or for a
 * popup the landing page that hands the result to the workspace window and closes.
 */
export async function completeLogin(callbackUrl: URL): Promise<string> {
  const config = settings();
  if (callbackUrl.origin !== config.origin.origin || callbackUrl.pathname !== "/auth/callback")
    throw new LoginCallbackError("invalid");
  const tx = await loginTransaction(config);
  const { verifier, state, nonce, returnTo, popup, createdAt } = tx.data;
  await tx.clear();
  if (!verifier || !state || !nonce || !createdAt || Date.now() - createdAt > 600_000)
    throw new LoginCallbackError("expired");
  let tokens: Awaited<ReturnType<typeof oidc.authorizationCodeGrant>>;
  try {
    tokens = await oidc.authorizationCodeGrant(await provider(config), callbackUrl, {
      pkceCodeVerifier: verifier,
      expectedState: state,
      expectedNonce: nonce,
      idTokenExpected: true,
    });
  } catch (error) {
    if (error instanceof oidc.AuthorizationResponseError)
      throw new LoginCallbackError(error.error === "access_denied" ? "forbidden" : "expired");
    if (error instanceof oidc.ResponseBodyError && error.error === "invalid_grant")
      throw new LoginCallbackError("expired");
    throw new LoginCallbackError("unavailable");
  }
  const claims = tokens.claims();
  if (!claims?.sub || claims.iss !== config.issuer.origin || !tokens.access_token)
    throw new LoginCallbackError("invalid");
  let info: Awaited<ReturnType<typeof oidc.fetchUserInfo>>;
  try {
    info = await oidc.fetchUserInfo(await provider(config), tokens.access_token, claims.sub);
  } catch (error) {
    throw new LoginCallbackError(isRejectedUserInfoCredential(error) ? "expired" : "unavailable");
  }
  if (info.email_verified !== true || websiteRoles(info.hsulab_roles).length === 0)
    throw new LoginCallbackError("forbidden");
  const session = await websiteSession(config);
  await session.update({
    issuer: config.issuer.origin,
    subject: claims.sub,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Math.min(claims.exp * 1000, Date.now() + VERIFIED_WINDOW_MS),
  });
  const path = safeReturnPath(returnTo ?? null);
  return popup && isPopupNonce(popup) ? popupLandingPath(popup, path) : path;
}

/** Only explicitly assigned website roles grant permissions here. */
export function websiteRoles(value: unknown): ("member" | "editor" | "admin")[] {
  if (!Array.isArray(value) || !value.every((role) => typeof role === "string")) return [];
  return (["member", "editor", "admin"] as const).filter((role) =>
    value.includes(`website:${role}`),
  );
}

export function isRejectedUserInfoCredential(error: unknown): boolean {
  return error instanceof oidc.WWWAuthenticateChallengeError && error.status === 401;
}

export function isRejectedRefreshCredential(error: unknown): boolean {
  return error instanceof oidc.ResponseBodyError && error.error === "invalid_grant";
}

export async function currentIdentity() {
  if (!isIdentityConfigured()) return null;
  const config = settings();
  if (!getCookie(cookieName(config, "session"))) return null;
  const session = await websiteSession(config);
  if (session.data.issuer !== config.issuer.origin || !session.data.subject) return null;
  if (
    !session.data.accessToken ||
    !session.data.expiresAt ||
    session.data.expiresAt <= Date.now()
  ) {
    const renewed = await renewSession(config, session);
    if (renewed === "ended") return null;
    if (renewed === "unavailable") return { state: "unavailable" as const };
  }
  const { issuer, subject, accessToken } = session.data;
  if (!issuer || !subject || !accessToken) return null;
  let checked = verifiedUsers.get(accessToken);
  if (!checked || checked.until <= Date.now()) {
    // An expired cache entry is never extended: during an outage access is unavailable.
    if (Date.now() < userInfoOutage.retryAt) return { state: "unavailable" as const };
    let info: Awaited<ReturnType<typeof oidc.fetchUserInfo>>;
    const observedAt = new Date(Date.now());
    try {
      info = await oidc.fetchUserInfo(await provider(config), accessToken, subject);
    } catch (error) {
      if (isRejectedUserInfoCredential(error)) {
        verifiedUsers.delete(accessToken);
        await session.clear();
        return null;
      }
      userInfoOutage.failures++;
      userInfoOutage.retryAt =
        Date.now() +
        Math.min(
          USERINFO_BACKOFF_MS.first * 2 ** (userInfoOutage.failures - 1),
          USERINFO_BACKOFF_MS.max,
        );
      return { state: "unavailable" as const };
    }
    userInfoOutage.failures = 0;
    userInfoOutage.retryAt = 0;
    const account = await recordVerifiedAccount(issuer, subject, info, observedAt);
    if (account === "unavailable") return { state: "unavailable" as const };
    if (!account) {
      verifiedUsers.delete(accessToken);
      await session.clear();
      return null;
    }
    // An administrator's verified session lets the site re-check bound accounts with Portal.
    if (account.roles.includes("admin")) scheduleCentralAccountSync(config.issuer, accessToken);
    checked = { ...account, until: Date.now() + VERIFIED_CACHE_MS };
    if (verifiedUsers.size >= 1000) verifiedUsers.clear();
    verifiedUsers.set(accessToken, checked);
  }
  if (checked.subject !== subject) return null;
  return memberIdentity(issuer, subject, checked);
}

/** What Portal verified about an account, from UserInfo or from token introspection. */
export type VerifiedClaims = {
  email?: unknown;
  email_verified?: unknown;
  hsulab_roles?: unknown;
  name?: unknown;
  preferred_username?: unknown;
};
export type VerifiedAccount = {
  subject: string;
  roles: ("member" | "editor" | "admin")[];
  displayName: string;
  email: string | null;
};

/**
 * Records a fresh Portal answer for `(issuer, subject)`: the notification address and level
 * snapshots, and whether sessionless channels may reach the account. Returns the account when
 * it holds a website role and a verified address, null when Portal answered that it has no
 * website access (the account is marked revoked), or "unavailable" when recording failed.
 * Only call with claims from the configured issuer after the subject was validated.
 */
export async function recordVerifiedAccount(
  issuer: string,
  subject: string,
  info: VerifiedClaims,
  observedAt: Date,
): Promise<VerifiedAccount | null | "unavailable"> {
  try {
    await syncNotificationEmail(
      issuer,
      subject,
      {
        email: info.email,
        email_verified: info.email_verified === true && websiteRoles(info.hsulab_roles).length > 0,
      },
      observedAt,
    );
  } catch {
    return "unavailable";
  }
  const roles = websiteRoles(info.hsulab_roles);
  try {
    // Recipient choice for administrator notifications only; never authorization.
    await syncNotifyLevel(
      issuer,
      subject,
      info.email_verified === true ? websiteLevel(roles) : null,
      observedAt,
    );
  } catch {
    return "unavailable";
  }
  if (info.email_verified !== true || roles.length === 0) {
    // Portal answered for this account: it has no website role (or no verified address).
    // Sessionless channels (ICS, push actions, delivery) stop until a verified sign-in.
    await markIdentityRevoked(issuer, subject, observedAt).catch(() => undefined);
    return null;
  }
  try {
    await clearIdentityRevoked(issuer, subject);
  } catch {
    return "unavailable";
  }
  return {
    subject,
    roles,
    displayName:
      z.string().trim().min(1).max(200).safeParse(info.name).data ??
      z.string().trim().min(1).max(200).safeParse(info.preferred_username).data ??
      subject,
    email: z.email().max(254).safeParse(info.email).data ?? null,
  };
}

/**
 * The signed-in identity for a verified account: its bound member profile, provisioned
 * (unlisted) on first use. Never claims an existing profile by email.
 */
export async function memberIdentity(
  issuer: string,
  subject: string,
  checked: { roles: string[]; displayName: string; email: string | null },
) {
  try {
    // Only verified website roles reach here. Never claim an existing profile by email.
    const db = websiteDb();
    const where = {
      centralIssuer_centralSubject: { centralIssuer: issuer, centralSubject: subject },
    };
    const select = { id: true, displayName: true, title: true } as const;
    let member = await db.member.findUnique({ where, select });
    if (!member) {
      const { displayName, email } = checked;
      try {
        member = await db.$transaction(async (tx) => {
          const id = newId();
          const created = await tx.member.create({
            data: {
              id,
              slug: await freeSlug(tx, "member", memberSlugBase(displayName, id)),
              centralIssuer: issuer,
              centralSubject: subject,
              displayName,
              isListed: false,
              notificationEmail: email,
              notificationEmailObservedAt: new Date(),
              notifyLevel: websiteLevel(checked.roles),
              notifyLevelObservedAt: new Date(),
            },
            select,
          });
          // Lets administrators tell login-created profiles from curated ones.
          await tx.contentAudit.create({
            data: {
              kind: "member",
              contentId: created.id,
              action: "auto-create",
              actorIssuer: issuer,
              actorSubject: subject,
              actorMemberId: created.id,
              version: 1,
            },
          });
          await notify(tx, memberBoundTopic, {
            recipients: await siteAdminIds(tx),
            subject: { type: "member", id: created.id },
            data: { name: created.displayName, origin: "auto-create" },
            dedupeKey: `membership.member_bound:${created.id}:1`,
          });
          return created;
        });
      } catch {
        // A concurrent first request may have created it.
        member = await db.member.findUnique({ where, select });
        if (!member) throw new Error("Member provisioning failed");
      }
    }
    return { state: "authenticated" as const, subject, issuer, roles: checked.roles, member };
  } catch {
    return { state: "unavailable" as const };
  }
}

/**
 * RFC 7662 introspection of a bearer token at Portal, authenticated as this site's confidential
 * client. The caller validates `active`, audience, issuer and expiry.
 */
export async function introspectAccessToken(token: string) {
  const config = settings();
  return oidc.tokenIntrospection(await provider(config), token);
}

/** The configured issuer origin (no trailing slash), as `iss` claims carry it. */
export function identityIssuer(): string {
  return settings().issuer.origin;
}

// Public navigation reads only this site's short-lived cookie. It must never
// depend on Portal or the member database to render public pages.
export async function hasWebsiteSession(): Promise<boolean> {
  if (!isIdentityConfigured()) return false;
  try {
    const config = settings();
    if (!getCookie(cookieName(config, "session"))) return false;
    const session = await websiteSession(config);
    // A renewable session counts as signed in; protected reads renew or reject it.
    return (
      session.data.issuer === config.issuer.origin &&
      Boolean(session.data.subject) &&
      (Boolean(session.data.refreshToken) ||
        Boolean(session.data.expiresAt && session.data.expiresAt > Date.now()))
    );
  } catch {
    return false;
  }
}

/**
 * Ends this site's session and returns where the browser goes next: Portal's sign-out page,
 * which ends the central session and every app's sign-in ("log out everywhere"), then comes
 * back to the workspace's sign-in page with 已登出 (also the fallback when Portal is
 * unreachable). The browser
 * may name its push endpoint so that device is removed from this account.
 */
export async function endSession(pushEndpoint: string | null = null): Promise<string> {
  if (!isIdentityConfigured()) return signedOutPath;
  const config = settings();
  const session = await websiteSession(config);
  if (session.data.accessToken) verifiedUsers.delete(session.data.accessToken);
  const { refreshToken, issuer, subject } = session.data;
  // This browser's push device stops with the sign-in: the next person on it gets nothing.
  if (pushEndpoint && issuer === config.issuer.origin && subject)
    await websiteDb()
      .pushSubscription.deleteMany({
        where: {
          endpoint: pushEndpoint,
          member: { centralIssuer: issuer, centralSubject: subject },
        },
      })
      .catch(() => undefined);
  await session.clear();
  try {
    const client = await provider(config);
    if (refreshToken)
      // Best effort: Portal also rejects it once the central session ends.
      await oidc
        .tokenRevocation(client, refreshToken, { token_type_hint: "refresh_token" })
        .catch(() => undefined);
    // The registered return address is the workspace's sign-in page (inside the installed app's
    // scope). Portal echoes `state`, which the page reads as 已登出. Portal accepts only the
    // address registered for this client: the operator must register `signOutReturnUri`.
    return oidc.buildEndSessionUrl(client, {
      client_id: config.clientId,
      post_logout_redirect_uri: signOutReturnUri(config.origin.origin),
      state: SIGNED_OUT_STATE,
    }).href;
  } catch {
    return signedOutPath;
  }
}

export async function fetchCentralAccounts(filter: DirectoryFilter) {
  const config = settings();
  const session = await websiteSession(config);
  if (
    !session.data.accessToken ||
    !session.data.expiresAt ||
    session.data.expiresAt <= Date.now()
  ) {
    if ((await renewSession(config, session)) !== "renewed") throw new Error("Expired session");
  }
  const token = session.data.accessToken;
  if (!token) throw new Error("Expired session");
  return fetchDirectory(config.issuer, token, filter);
}
