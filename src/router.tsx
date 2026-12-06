import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { trackRouter } from "@/app/router-refresh";
import { ErrorScreen, NotFoundScreen } from "@/app/pages/error-pages";

const inWorkspace = (path: string) => path === "/workspace" || path.startsWith("/workspace/");

export function getRouter() {
  const router = createRouter({
    routeTree,
    // The public site. The workspace scrolls its own content area and keeps positions with the
    // shared navigation module's router driver (installed by the workspace shell) instead.
    scrollRestoration: ({ location }) => !inWorkspace(location.pathname),
    // Pages left behind keep no cached data: Back and revisits load what the server holds now
    // instead of showing an older copy first (pages copy loader data into editable state).
    defaultGcTime: 0,
    defaultNotFoundComponent: NotFoundScreen,
    defaultErrorComponent: ErrorScreen,
  });
  trackRouter(router);
  return router;
}
