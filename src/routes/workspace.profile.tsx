import { createFileRoute, redirect } from "@tanstack/react-router";
import { UserRoundX } from "lucide-react";
import { getOwnProfile } from "@/features/members/server/member-admin.functions";
import { getPublicAuthStatus } from "@/features/auth/public-auth.functions";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { EmptyState, ErrorState, Page } from "@/features/workspace/shell/page";
import { ProfileForm } from "@/features/members/admin/profile-form";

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
  component: Profile,
});

function Profile() {
  const { profile } = Route.useLoaderData();
  if (profile.state === "FORBIDDEN")
    return (
      <Page width="narrow">
        <EmptyState
          icon={<UserRoundX />}
          title="帳號尚未關聯成員資料"
          description="目前帳號尚未關聯實驗室成員資料，請洽網站管理員。"
        />
      </Page>
    );
  if (profile.state !== "ready")
    return (
      <Page width="narrow">
        <ErrorState title="個人資料暫時無法讀取" onRetry={() => window.location.reload()} />
      </Page>
    );
  return <ProfileForm initial={profile.item} />;
}
