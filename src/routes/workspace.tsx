import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import adminCss from "@/features/workspace/admin.css?url";
import { getWorkspaceSummary } from "@/features/workspace/workspace-summary.functions";
import { getPublicAuthStatus } from "@/features/auth/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { WorkspaceShell } from "@/features/workspace/shell/workspace-shell";
import { ConfirmationProvider } from "@/features/workspace/ui/confirm";
import { TooltipProvider } from "@/shared/ui/tooltip";
import { Toaster } from "@/shared/ui/sonner";

export const Route = createFileRoute("/workspace")({
  beforeLoad: ({ location }) => requireWorkspaceAccess(location.href),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { name: "theme-color", content: "#f6f5f0" },
    ],
    links: [{ rel: "stylesheet", href: adminCss }],
  }),
  // The shell summary (name, role, badges) changes rarely; avoid refetching on every tab switch.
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
                  canManage: summary.canManage,
                  pending: summary.pending,
                  drafts: summary.drafts,
                }
              : null
          }
        >
          <Outlet />
        </WorkspaceShell>
        <Toaster position="bottom-right" richColors={false} closeButton />
      </ConfirmationProvider>
    </TooltipProvider>
  );
}
