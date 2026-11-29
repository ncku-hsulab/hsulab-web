import type { AnyRouter } from "@tanstack/react-router";

const NAVIGATE = "hsulab:navigate";
const RECOVERED_KEY = "hsulab.workspace.recovered-build";
/** At most one release check per this interval (on returning to the app). */
const CHECK_EVERY_MS = 5 * 60_000;

const inWorkspace = (path: string) =>
  path === "/workspace" || path.startsWith("/workspace/") || path.startsWith("/workspace?");

/** A notification's page for this window, from the service worker's message. */
export function workspaceMessageUrl(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const message = data as { type?: unknown; url?: unknown };
  if (message.type !== NAVIGATE || typeof message.url !== "string") return null;
  const url = message.url;
  if (!url.startsWith("/") || url.startsWith("//") || url.includes("\\")) return null;
  return inWorkspace(url) ? url : null;
}

/** The build's client entry, as named by a server-rendered page. */
export function releaseEntry(html: string): string | null {
  return /<script\b[^>]*\btype="module"[^>]*\bsrc="(\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? null;
}

const loadedEntry = () =>
  document
    .querySelector<HTMLScriptElement>('script[type="module"][src^="/assets/"]')
    ?.getAttribute("src") ?? null;

/**
 * An installed app can stay open for days. When it comes back to the foreground, it asks the
 * server which build is current; after a release, the next page change loads the new build
 * as a full page (a navigation that already passed any leave-page check, so no draft is
 * dropped). The service worker is checked for updates at the same time. Returns a cleanup.
 */
export function watchForNewRelease(router: AnyRouter): () => void {
  const current = loadedEntry();
  let stale = false;
  let lastCheck = Date.now();
  async function check() {
    if (stale || !current || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    void navigator.serviceWorker
      ?.getRegistration("/workspace")
      .then((registration) => registration?.update())
      .catch(() => undefined);
    try {
      const response = await fetch("/workspace/sign-in?returnTo=%2Fworkspace", {
        cache: "no-store",
        credentials: "omit",
        headers: { Accept: "text/html" },
        signal: AbortSignal.timeout(5000),
      });
      const latest = response.ok ? releaseEntry(await response.text()) : null;
      if (latest && latest !== current) stale = true;
    } catch {
      // Offline or deploying: try again on the next return.
    }
  }
  const onVisible = () => {
    if (document.visibilityState === "visible") void check();
  };
  document.addEventListener("visibilitychange", onVisible);
  const unsubscribe = router.subscribe("onBeforeNavigate", ({ toLocation, pathChanged }) => {
    if (stale && pathChanged) window.location.assign(toLocation.href);
  });
  // A chunk of the old build is gone after a release: load the page again, once per build.
  const onPreloadError = () => {
    try {
      if (sessionStorage.getItem(RECOVERED_KEY) === current) return;
      sessionStorage.setItem(RECOVERED_KEY, current ?? "");
    } catch {
      return;
    }
    window.location.reload();
  };
  window.addEventListener("vite:preloadError", onPreloadError);
  return () => {
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("vite:preloadError", onPreloadError);
    unsubscribe();
  };
}
