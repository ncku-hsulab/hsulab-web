import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import adminCss from "@/features/workspace/styles/admin.css?url";
import { getWorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { WorkspaceShell } from "@/features/workspace/components/workspace-shell";
import { ConfirmationProvider } from "@/features/workspace/components/confirm";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  useWorkspaceBadges,
  WorkspaceBadgesContext,
} from "@/features/workspace/hooks/use-workspace-badges";
import { WorkspaceToaster } from "@/features/workspace/components/workspace-toaster";

export const Route = createFileRoute("/workspace")({
  beforeLoad: ({ location }) => requireWorkspaceAccess(location.href),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { name: "theme-color", content: "#f6f5f0" },
      // Installed from the Home Screen, iOS opens the workspace without browser chrome.
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "網站管理" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
    ],
    links: [
      { rel: "stylesheet", href: adminCss },
      { rel: "manifest", href: "/app/manifest.json" },
      { rel: "apple-touch-icon", href: "/app/apple-touch-icon.png" },
    ],
  }),
  // Keep page data cached during navigation; badge counts refresh independently.
  staleTime: 30_000,
  loader: async ({ location }) => {
    const result = await getWorkspaceSummary();
    if (result.configured && !result.identity && !(await getPublicAuthStatus()).signedIn)
      throw redirect({
        href: `/auth/login?returnTo=${encodeURIComponent(location.href)}`,
        reloadDocument: true,
      });
    return result;
  },
  component: WorkspaceLayout,
});

function WorkspaceLayout() {
  const { identity, summary } = Route.useLoaderData();
  const badges = useWorkspaceBadges(summary);
  const displayName =
    identity?.state === "authenticated" ? (identity.member?.displayName ?? "") : "";
  return (
    <TooltipProvider delayDuration={200}>
      <ConfirmationProvider>
        <WorkspaceShell
          user={
            summary
              ? {
                  displayName,
                  level: summary.level,
                  pending: badges?.pending ?? 0,
                  drafts: badges?.drafts ?? 0,
                  tourDue: summary.tourDue,
                }
              : null
          }
        >
          <WorkspaceBadgesContext.Provider value={badges}>
            <Outlet />
          </WorkspaceBadgesContext.Provider>
        </WorkspaceShell>
        <WorkspaceToaster />
      </ConfirmationProvider>
    </TooltipProvider>
  );
}
