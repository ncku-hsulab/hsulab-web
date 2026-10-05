import type { createRouter } from "@tanstack/react-router";
import { activeNavKey, parentOf } from "./nav";

export function supportsRouteSnapshots() {
  return (
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function" &&
    CSS.supports("selector(:active-view-transition-type(workspace))")
  );
}

// The router's own option type; @tanstack/react-router does not re-export it by name.
type ViewTransitionOptions = Exclude<
  NonNullable<Parameters<typeof createRouter>[0]["defaultViewTransition"]>,
  boolean
>;

const inWorkspace = (path: string) => path === "/workspace" || path.startsWith("/workspace/");

export const workspaceTransitionTypes: ViewTransitionOptions["types"] = ({
  fromLocation,
  toLocation,
  pathChanged,
}) => {
  if (
    !fromLocation ||
    !inWorkspace(fromLocation.pathname) ||
    !inWorkspace(toLocation.pathname) ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return false;
  }
  const from = activeNavKey(fromLocation.pathname, fromLocation.searchStr);
  const to = activeNavKey(toLocation.pathname, toLocation.searchStr);
  // Profile categories are sub-pages on phones (push/pop); wide screens swap the pane in place.
  if (!pathChanged && from === "profile" && to === "profile") {
    const opened = (search: string) => new URLSearchParams(search).has("section");
    const before = opened(fromLocation.searchStr);
    const after = opened(toLocation.searchStr);
    if (before === after || window.matchMedia("(min-width: 1024px)").matches) return false;
    return ["workspace", after ? "forward" : "back"];
  }
  // Filters, refreshes and hash changes update the current page without replaying it.
  if (!pathChanged && from === to) return false;
  const direction = Number(Boolean(parentOf[to])) - Number(Boolean(parentOf[from]));
  return ["workspace", direction > 0 ? "forward" : direction < 0 ? "back" : "sibling"];
};
