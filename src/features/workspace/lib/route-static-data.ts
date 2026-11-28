/** Route `staticData` the workspace shell reads. */
declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /**
     * The page keeps the same view (no page transition, no remount) when only its search
     * params change, e.g. analytics sub-tabs.
     */
    stableView?: boolean;
  }
}

/**
 * The key the workspace's page transition uses for a match. A match id includes its loader
 * deps (search params), so a page whose views live in search params would remount — and
 * replay every entrance — on each sub-tab; `stableView` pages key by route instead.
 */
export function routeViewKey(
  match: { id: string; routeId: string; staticData?: { stableView?: boolean } } | undefined,
) {
  if (!match) return undefined;
  return match.staticData?.stableView ? match.routeId : match.id;
}
