import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { CliPage } from "@/features/cli/pages/cli-page";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/cli")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/cli", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "hsulab-cli — HsuLab 網站管理" }] }),
  component: Cli,
});

function Cli() {
  const { identity } = layout.useLoaderData();
  return (
    <CliPage
      name={identity?.state === "authenticated" ? identity.member?.displayName : undefined}
    />
  );
}
