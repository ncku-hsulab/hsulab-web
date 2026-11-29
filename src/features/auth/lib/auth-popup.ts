/**
 * Signing in from the installed workspace (see `authWindowMode`): Portal opens in a separate
 * browser window; the sign-in ends on /workspace/sign-in?done=<nonce>, which hands the result
 * back to the workspace window and closes.
 *
 * The result travels on three paths, because Portal's pages may cut `window.opener`
 * (Cross-Origin-Opener-Policy): a BroadcastChannel, a storage event and postMessage. Each
 * message names the attempt's nonce, which only the workspace window holds (sessionStorage);
 * a message without the current nonce, or from another origin, is ignored.
 */

export const AUTH_CHANNEL = "hsulab-workspace-auth";
const MESSAGE_TYPE = "hsulab:workspace-sign-in";
const PENDING_KEY = "hsulab.workspace.sign-in";
const RESULT_KEY = "hsulab.workspace.sign-in.result";
const NONCE = /^[A-Za-z0-9_-]{22,64}$/;
/** How long a late result (after the window closed or lost its opener) is still accepted. */
const LISTEN_MS = 10 * 60_000;

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export type AuthPopupMessage = { type: typeof MESSAGE_TYPE; nonce: string; result: string };

/** Starts an attempt: a fresh nonce, kept in this window only. */
export function newAuthAttempt(
  storage: Storage,
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (bytes) => crypto.getRandomValues(bytes),
): string {
  const bytes = random(new Uint8Array(24));
  const nonce = btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  try {
    storage.setItem(PENDING_KEY, nonce);
  } catch {
    // Without storage the nonce still lives in the waiting closure.
  }
  return nonce;
}

/** The result's query string, when `data` is this attempt's message; otherwise null. */
export function readAuthMessage(
  data: unknown,
  expectedNonce: string | null,
  origin?: { actual: string; expected: string },
): URLSearchParams | null {
  if (origin && origin.actual !== origin.expected) return null;
  if (!expectedNonce || !NONCE.test(expectedNonce)) return null;
  if (typeof data !== "object" || data === null) return null;
  const message = data as Partial<AuthPopupMessage>;
  if (message.type !== MESSAGE_TYPE || message.nonce !== expectedNonce) return null;
  if (typeof message.result !== "string" || message.result.length > 4096) return null;
  return new URLSearchParams(message.result);
}

/** A window about the size of a sign-in page, centred over the app window. */
export function popupFeatures(
  win: Pick<Window, "screenX" | "screenY" | "outerWidth" | "outerHeight">,
) {
  const width = 520;
  const height = 720;
  const left = Math.max(0, Math.round(win.screenX + (win.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(win.screenY + (win.outerHeight - height) / 2));
  return `popup,width=${width},height=${height},left=${left},top=${top}`;
}

/**
 * Opens the sign-in in a popup; when that is blocked, in a new tab. Never in this window:
 * the app window stays on the workspace. Null when the browser refused both.
 */
export function openAuthWindow(
  url: string,
  win: Pick<Window, "open" | "screenX" | "screenY" | "outerWidth" | "outerHeight"> = window,
): Window | null {
  return win.open(url, "hsulab-auth", popupFeatures(win)) ?? win.open(url, "_blank");
}

/**
 * Waits for the attempt's result. `onClosed` runs once when the window is seen closed (the app
 * returns to idle); a result can still arrive afterwards, because Portal's pages may make an
 * open window look closed. Returns a cleanup.
 */
export function watchAuthPopup({
  nonce,
  popup,
  onResult,
  onClosed,
  win = window,
}: {
  nonce: string;
  popup: Pick<Window, "closed">;
  onResult: (result: URLSearchParams) => void;
  onClosed: () => void;
  win?: Window;
}): () => void {
  let done = false;
  let closedSeen = false;
  const channel =
    typeof BroadcastChannel === "function" ? new BroadcastChannel(AUTH_CHANNEL) : null;
  const finish = (result: URLSearchParams | null) => {
    if (!result || done) return;
    done = true;
    cleanup();
    try {
      win.sessionStorage.removeItem(PENDING_KEY);
    } catch {
      // Nothing kept.
    }
    onResult(result);
  };
  const onChannel = (event: MessageEvent<unknown>) => finish(readAuthMessage(event.data, nonce));
  const onMessage = (event: MessageEvent<unknown>) =>
    finish(
      readAuthMessage(event.data, nonce, { actual: event.origin, expected: win.location.origin }),
    );
  const onStorage = (event: StorageEvent) => {
    if (event.key !== RESULT_KEY || !event.newValue) return;
    try {
      finish(readAuthMessage(JSON.parse(event.newValue), nonce));
    } catch {
      // Not ours.
    }
  };
  channel?.addEventListener("message", onChannel);
  win.addEventListener("message", onMessage);
  win.addEventListener("storage", onStorage);
  const poll = win.setInterval(() => {
    if (closedSeen || !popup.closed) return;
    closedSeen = true;
    onClosed();
  }, 500);
  const expire = win.setTimeout(() => cleanup(), LISTEN_MS);
  function cleanup() {
    done = true;
    channel?.close();
    win.removeEventListener("message", onMessage);
    win.removeEventListener("storage", onStorage);
    win.clearInterval(poll);
    win.clearTimeout(expire);
  }
  return cleanup;
}

/**
 * On the popup's landing page: hands `result` (a query string) to the workspace window and
 * tries to close. Browsers may keep the window open; the page then shows the way back.
 */
export function reportAuthPopup(nonce: string, result: string, win: Window = window): void {
  if (!NONCE.test(nonce)) return;
  const message: AuthPopupMessage = { type: MESSAGE_TYPE, nonce, result };
  try {
    const channel = new BroadcastChannel(AUTH_CHANNEL);
    channel.postMessage(message);
    channel.close();
  } catch {
    // Older browsers: the other paths remain.
  }
  try {
    win.localStorage.setItem(RESULT_KEY, JSON.stringify(message));
    win.localStorage.removeItem(RESULT_KEY);
  } catch {
    // Storage blocked.
  }
  try {
    win.opener?.postMessage(message, win.location.origin);
  } catch {
    // Opener gone.
  }
  win.close();
}
