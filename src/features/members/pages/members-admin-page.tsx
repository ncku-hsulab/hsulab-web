import { getAdminMembers } from "@/features/members/server/member-admin.functions";
import { ErrorState, Page } from "@/features/workspace/components/page-layout";
import { useMemberAdmin } from "@/features/members/hooks/use-member-admin";
import { Button } from "@/components/ui/button";
import { MemberEditor } from "@/features/members/components/member-editor";
import { MemberList } from "@/features/members/components/member-list";

/** Members admin: the directory list, or the editor for one member. */
export function MembersAdminPage({
  listing,
  selfId,
}: {
  listing: Awaited<ReturnType<typeof getAdminMembers>>;
  selfId: string | null;
}) {
  const admin = useMemberAdmin(listing, selfId);
  if (admin.listing.state === "FORBIDDEN")
    return (
      <Page width="narrow">
        <ErrorState
          title="需要網站管理權限"
          description="請先以已授權的網站管理員帳號登入。"
          action={
            <Button asChild>
              <a href="/auth/login?returnTo=%2Fworkspace%2Fmembers">前往登入</a>
            </Button>
          }
        />
      </Page>
    );
  if (admin.listing.state !== "ready")
    return (
      <Page width="narrow">
        <ErrorState
          title="成員資料暫時無法讀取"
          onRetry={() => void admin.actions.loadFirst(admin.filters.applied)}
          retrying={admin.loading}
        />
      </Page>
    );
  return admin.mode === "list" ? <MemberList admin={admin} /> : <MemberEditor admin={admin} />;
}
