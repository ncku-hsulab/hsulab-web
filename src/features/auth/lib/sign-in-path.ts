import { safeReturnPath } from "./return-path";

/**
 * The workspace's own sign-in page. Every "please sign in" inside the workspace leads here
 * rather than straight to Portal: the page is inside the installed app's scope and decides
 * how to reach Portal (this window, or a popup from the installed app).
 */
export const signInRoute = "/workspace/sign-in";

export function workspaceSignInPath(returnTo: string): string {
  return `${signInRoute}?returnTo=${encodeURIComponent(safeReturnPath(returnTo))}`;
}

/** After signing out (and when Portal's sign-out cannot be reached). */
export const signedOutPath = `${signInRoute}?returnTo=%2Fworkspace&signedOut=1`;

/** Portal echoes this `state` to the registered post-logout address after its sign-out. */
export const SIGNED_OUT_STATE = "workspace-signed-out";

/**
 * The post-logout address sent to Portal. It lives inside the installed workspace's scope
 * (`/workspace`), so an installed app keeps the return inside its own window instead of
 * opening the public site in the browser. Portal accepts only an exactly registered address.
 */
export const signOutReturnUri = (origin: string): string => new URL(signInRoute, origin).href;

export type SignInSearch = { returnTo: string; signedOut?: true; done?: string };

/**
 * Reads /workspace/sign-in's search. `signedOut` comes from the sign-out return (`state`), from
 * the older home-page return (`signedOut=1`); both show 已登出 and never continue on their own.
 */
export function parseSignInSearch(search: Record<string, unknown>): SignInSearch {
  // The router writes the parsed value back into the URL, so `true` must read back too.
  const signedOut =
    search.signedOut === 1 ||
    search.signedOut === "1" ||
    search.signedOut === true ||
    search.signedOut === "true" ||
    search.state === SIGNED_OUT_STATE;
  return {
    returnTo: safeReturnPath(search.returnTo),
    ...(signedOut ? { signedOut: true as const } : {}),
    ...(isPopupNonce(search.done) ? { done: search.done } : {}),
  };
}

/** A popup attempt's nonce (see auth-popup.ts); also bounds what the URL may carry. */
export const isPopupNonce = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{22,64}$/.test(value);

/** The popup's last page: it reports to the workspace window, then closes. */
export function popupLandingPath(nonce: string, returnTo: string): string {
  return `${signInRoute}?${new URLSearchParams({ returnTo: safeReturnPath(returnTo), done: nonce })}`;
}
