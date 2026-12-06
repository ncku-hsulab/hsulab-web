import { UserRoundX } from "lucide-react";
import { getOwnProfile } from "@/features/members/server/member-admin.functions";
import { DataState, EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { ProfileForm } from "@/features/members/components/profile-form";
import type { ProfileSection } from "@/features/members/lib/profile-sections";

/** The signed-in member's own public profile: an overview and one sub-page per category. */
export function ProfilePage({
  profile,
  section,
}: {
  profile: Awaited<ReturnType<typeof getOwnProfile>>;
  section?: ProfileSection;
}) {
  if (profile.state === "FORBIDDEN")
    return (
      <>
        <PageHeader title="我的公開頁" phoneTitle="large" />
        <EmptyState
          icon={<UserRoundX />}
          title="帳號尚未關聯成員資料"
          info="目前帳號尚未關聯實驗室成員資料，請洽網站管理員。"
        />
      </>
    );
  if (profile.state !== "ready")
    return (
      <>
        <PageHeader title="我的公開頁" phoneTitle="large" />
        <DataState
          status="error"
          message="個人資料暫時無法讀取。"
          onRetry={() => window.location.reload()}
        />
      </>
    );
  return <ProfileForm initial={profile.item} section={section} />;
}
