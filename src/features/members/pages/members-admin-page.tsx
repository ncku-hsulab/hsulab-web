import { useEffect, useRef } from "react";
import { getAdminMembers } from "@/features/members/server/member-admin.functions";
import type { getMemberDirectory } from "@/features/members/server/member-directory.functions";
import { ErrorState, Page } from "@/features/workspace/components/page-layout";
import { useMemberAdmin } from "@/features/members/hooks/use-member-admin";
import { Button } from "@/components/ui/button";
import { MemberEditor } from "@/features/members/components/member-editor";
import { MemberList, type MemberTab } from "@/features/members/components/member-list";
import { ViewTransition } from "@/features/workspace/components/view-transition";

/** Members admin: account management or the public directory, or one member's editor. */
export function MembersAdminPage({
  listing,
  directory,
  selfId,
  tab,
  openId,
}: {
  listing: Awaited<ReturnType<typeof getAdminMembers>>;
  directory: Awaited<ReturnType<typeof getMemberDirectory>> | null;
  selfId: string | null;
  tab: MemberTab;
  /** Opens this member's editor once. */
  openId?: string;
}) {
  const admin = useMemberAdmin(listing, selfId);
  const opened = useRef(false);
  useEffect(() => {
    if (!openId || opened.current) return;
    opened.current = true;
    void admin.actions.openMember(openId);
  }, [openId, admin.actions]);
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
  const editing = admin.mode !== "list";
  return (
    <ViewTransition viewKey={editing ? "editor" : "list"} depth={editing ? 1 : 0}>
      {editing ? (
        <MemberEditor admin={admin} />
      ) : (
        <MemberList admin={admin} tab={tab} directory={directory} />
      )}
    </ViewTransition>
  );
}
