import { UserRoundX } from "lucide-react";
import { getOwnProfile } from "@/features/members/server/member-admin.functions";
import { EmptyState, ErrorState, Page } from "@/features/workspace/components/page-layout";
import { ProfileForm } from "@/features/members/components/profile-form";

/** The signed-in member's own public profile editor. */
export function ProfilePage({ profile }: { profile: Awaited<ReturnType<typeof getOwnProfile>> }) {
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
