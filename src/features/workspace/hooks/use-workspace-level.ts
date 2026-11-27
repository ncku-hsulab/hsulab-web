import { getRouteApi } from "@tanstack/react-router";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";

const workspace = getRouteApi("/workspace");

/**
 * The signed-in member's website level, for showing only the actions they may take. A hint
 * for the interface only: every server function authorizes on its own.
 */
export function useWorkspaceLevel(): WebsiteLevel | null {
  return workspace.useLoaderData({ select: (data) => data.summary?.level ?? null });
}
