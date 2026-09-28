import { createFileRoute, redirect } from "@tanstack/react-router";
import { getOwnProfile } from "@/features/members/server/member-admin.functions";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { ProfilePage } from "@/features/members/pages/profile-page";

export const Route = createFileRoute("/workspace/profile")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/profile", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "我的公開頁 — HsuLab 網站管理" }] }),
  loader: async () => {
    const profile = await getOwnProfile();
    const signedIn = profile.state === "ready" || (await getPublicAuthStatus()).signedIn;
    if (profile.state === "FORBIDDEN" && !signedIn)
      throw redirect({
        href: "/auth/login?returnTo=%2Fworkspace%2Fprofile",
        reloadDocument: true,
        headers: { "Cache-Control": "private, no-store" },
      });
    return { profile, signedIn };
  },
  component: ProfileRoute,
});

function ProfileRoute() {
  return <ProfilePage profile={Route.useLoaderData().profile} />;
}
