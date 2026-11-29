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

/** Portal echoes this `state` to the home page after its sign-out (RP-initiated logout). */
export const SIGNED_OUT_STATE = "workspace-signed-out";

/** A popup attempt's nonce (see auth-popup.ts); also bounds what the URL may carry. */
export const isPopupNonce = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{22,64}$/.test(value);

/** The popup's last page: it reports to the workspace window, then closes. */
export function popupLandingPath(nonce: string, returnTo: string): string {
  return `${signInRoute}?${new URLSearchParams({ returnTo: safeReturnPath(returnTo), done: nonce })}`;
}
