import { createRouter } from "@tanstack/react-router";
import { INTENT_HOVER_MS, LOADING_DELAY_MS, LOADING_MIN_MS } from "@ncku-hsulab/ui/loading";
import { routeTree } from "./routeTree.gen";
import { trackRouter } from "@/app/router-refresh";
import { ErrorScreen, NotFoundScreen } from "@/app/pages/error-pages";
import { currentCspNonce } from "@/app/csp-nonce";

const inWorkspace = (path: string) => path === "/workspace" || path.startsWith("/workspace/");

export function getRouter() {
  const router = createRouter({
    routeTree,
    // The public site. The workspace scrolls its own content area and keeps positions with the
    // shared navigation module's router driver (installed by the workspace shell) instead.
    scrollRestoration: ({ location }) => !inWorkspace(location.pathname),
    // Load a page's code and data on intent: a press at once, a hover or focus after a dwell.
    defaultPreload: "intent",
    defaultPreloadDelay: INTENT_HOVER_MS,
    // A preload counts as fresh for a click soon after it.
    defaultPreloadStaleTime: 30_000,
    // Revisits show the cached page at once and reload it in the background. Pages that copy
    // loader data into editable state re-seed from the newer data while nothing is being edited.
    defaultStaleTime: 30_000,
    // Pages visited this session stay in memory (never persisted) for half an hour.
    defaultGcTime: 30 * 60_000,
    // A slow load shows the route's placeholder only after LOADING_DELAY_MS, then for at least
    // LOADING_MIN_MS. Routes without a `pendingComponent` (the public site, sign-in) keep the
    // previous page on screen instead.
    defaultPendingMs: LOADING_DELAY_MS,
    defaultPendingMinMs: LOADING_MIN_MS,
    defaultNotFoundComponent: NotFoundScreen,
    defaultErrorComponent: ErrorScreen,
    // Inline scripts written while rendering this request carry its CSP nonce (none in the browser).
    ssr: { nonce: currentCspNonce() },
  });
  trackRouter(router);
  return router;
}
