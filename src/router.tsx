import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { trackRouter } from "@/app/router-refresh";
import { ErrorScreen, NotFoundScreen } from "@/app/pages/error-pages";
import {
  supportsRouteSnapshots,
  workspaceTransitionTypes,
} from "@/features/workspace/lib/route-motion";

export function getRouter() {
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    // Pages left behind keep no cached data: Back and revisits load what the server holds now
    // instead of showing an older copy first (pages copy loader data into editable state).
    defaultGcTime: 0,
    defaultViewTransition: supportsRouteSnapshots() ? { types: workspaceTransitionTypes } : false,
    defaultNotFoundComponent: NotFoundScreen,
    defaultErrorComponent: ErrorScreen,
  });
  trackRouter(router);
  return router;
}
