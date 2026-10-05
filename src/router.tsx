import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { ErrorScreen, NotFoundScreen } from "@/app/pages/error-pages";
import {
  supportsRouteSnapshots,
  workspaceTransitionTypes,
} from "@/features/workspace/lib/route-motion";

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultViewTransition: supportsRouteSnapshots() ? { types: workspaceTransitionTypes } : false,
    defaultNotFoundComponent: NotFoundScreen,
    defaultErrorComponent: ErrorScreen,
  });
}
