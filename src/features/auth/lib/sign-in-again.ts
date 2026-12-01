import { newAuthAttempt, openAuthWindow, watchAuthPopup } from "./auth-popup";

/**
 * Signing in again without leaving an editor: when a save finds the session ended, the editor
 * keeps every edit, opens the same sign-in window the installed app uses (auth-popup.ts), and
 * runs the interrupted save again once that window reports back.
 *
 * - needed: the session ended; the editor shows the way to sign in again.
 * - waiting: the sign-in window is open.
 * - blocked: the browser refused both a popup and a new tab.
 */
export type SignInAgainState = "idle" | "needed" | "waiting" | "blocked";

type Deps = {
  open: (url: string) => Window | null;
  watch: typeof watchAuthPopup;
  attempt: () => string;
};

const browserDeps = (): Deps => ({
  open: (url) => openAuthWindow(url),
  watch: watchAuthPopup,
  attempt: () => newAuthAttempt(window.sessionStorage),
});

/** Portal's sign-in in a window; it ends on the landing page that reports to this window. */
export const signInAgainUrl = (nonce: string) =>
  `/auth/login?${new URLSearchParams({ returnTo: "/workspace", popup: nonce })}`;

export function createSignInAgain(
  onState: (state: SignInAgainState) => void,
  deps: Deps = browserDeps(),
) {
  let state: SignInAgainState = "idle";
  let retry: (() => void) | null = null;
  let stop: (() => void) | null = null;
  const set = (next: SignInAgainState) => {
    state = next;
    onState(next);
  };

  return {
    get state() {
      return state;
    },
    /** The session ended during `then`; it runs again after signing in. The latest one wins. */
    require(then: () => void) {
      retry = then;
      if (state === "idle" || state === "blocked") set("needed");
    },
    /** Opens the sign-in window. Call it inside a click, so the browser lets the window open. */
    signIn() {
      stop?.();
      const nonce = deps.attempt();
      const popup = deps.open(signInAgainUrl(nonce));
      if (!popup) return set("blocked");
      set("waiting");
      let reported = false;
      stop = deps.watch({
        nonce,
        popup,
        onResult: () => {
          if (reported) return;
          reported = true;
          stop = null;
          const then = retry;
          retry = null;
          set("idle");
          then?.();
        },
        // Closed without a result: offer the button again. A late result is still accepted.
        onClosed: () => {
          if (state === "waiting") set("needed");
        },
      });
    },
    dispose() {
      stop?.();
      stop = null;
      retry = null;
    },
  };
}
