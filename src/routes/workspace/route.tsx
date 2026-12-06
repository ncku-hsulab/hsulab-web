import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import adminCss from "@/features/workspace/styles/admin.css?url";
import { getWorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { WorkspaceShell } from "@/features/workspace/components/workspace-shell";
import { workspaceAppHead } from "@/features/workspace/lib/app-head";
import { ConfirmationProvider } from "@/features/workspace/components/confirm";
import { TooltipProvider } from "@ncku-hsulab/ui/tooltip";
import { Toaster } from "@ncku-hsulab/ui/sonner";
import {
  useWorkspaceBadges,
  WorkspaceBadgesContext,
} from "@/features/workspace/hooks/use-workspace-badges";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";

export const Route = createFileRoute("/workspace")({
  beforeLoad: ({ location }) => requireWorkspaceAccess(location.href),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => {
    const app = workspaceAppHead();
    return {
      meta: [{ name: "robots", content: "noindex" }, ...app.meta],
      links: [{ rel: "stylesheet", href: adminCss }, ...app.links],
    };
  },
  // Keep page data cached during navigation; badge counts refresh independently.
  staleTime: 30_000,
  loader: async ({ location }) => {
    const result = await getWorkspaceSummary();
    if (result.configured && !result.identity && !(await getPublicAuthStatus()).signedIn)
      throw redirect({ href: workspaceSignInPath(location.href) });
    return result;
  },
  component: WorkspaceLayout,
});

function WorkspaceLayout() {
  const { identity, summary } = Route.useLoaderData();
  const badges = useWorkspaceBadges(summary);
  const member = identity?.state === "authenticated" ? identity.member : null;
  return (
    <TooltipProvider delayDuration={200}>
      <ConfirmationProvider>
        <WorkspaceShell
          user={
            summary && member
              ? {
                  id: member.id,
                  displayName: member.displayName ?? "",
                  level: summary.level,
                  pending: badges?.pending ?? 0,
                  drafts: badges?.drafts ?? 0,
                  tabs: summary.tabs,
                }
              : null
          }
        >
          <WorkspaceBadgesContext.Provider value={badges}>
            <Outlet />
          </WorkspaceBadgesContext.Provider>
        </WorkspaceShell>
        <Toaster position="top-center" />
      </ConfirmationProvider>
    </TooltipProvider>
  );
}
