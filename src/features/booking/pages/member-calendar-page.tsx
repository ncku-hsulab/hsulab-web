import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { Button } from "@ncku-hsulab/ui/button";
import { EmptyState, Page } from "@/features/workspace/components/page-layout";
import { MemberCalendar } from "@/features/booking/components/member-calendar";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";

/** 成員行事曆, once the member is signed in and linked. */
export function MemberCalendarPage({
  identity,
  configured,
  member,
  onPick,
}: Pick<WorkspaceSummary, "identity" | "configured"> & {
  member: string | null;
  onPick: (member: string | null) => void;
}) {
  const state = !configured
    ? { title: "尚未設定單一登入", description: "此環境尚未設定中央單一登入。" }
    : identity?.state === "unavailable"
      ? { title: "暫時無法驗證身份", description: "暫時無法驗證身份或讀取資料，請稍後再試。" }
      : !identity
        ? { title: "請先登入", description: "登入後才能查看成員的行事曆。", login: true }
        : !identity.member
          ? {
              title: "帳號尚未關聯成員檔案",
              description:
                "登入成功，但這個中央帳號尚未與網站成員檔案關聯，請由網站管理員完成關聯。",
            }
          : null;
  if (!state) return <MemberCalendar member={member} onPick={onPick} />;
  return (
    <Page width="wide">
      <EmptyState
        title={state.title}
        description={state.description}
        action={
          "login" in state && (
            <Button asChild>
              <a href={workspaceSignInPath("/workspace/calendar/members")}>前往登入</a>
            </Button>
          )
        }
      />
    </Page>
  );
}
