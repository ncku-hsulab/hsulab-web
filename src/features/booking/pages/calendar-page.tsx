import { type CalendarPreload } from "@/features/booking/hooks/use-calendar";
import type { WorkspaceSummary } from "@/features/workspace/server/workspace-summary.functions";
import { CalendarApp } from "@/features/booking/components/calendar-app";
import { Button } from "@/components/ui/button";
import { EmptyState, Page } from "@/features/workspace/components/page-layout";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";

/** Calendar and bookings, once the member is signed in and linked. */
export function CalendarPage({
  identity,
  configured,
  preloaded,
}: Pick<WorkspaceSummary, "identity" | "configured"> & { preloaded: CalendarPreload | null }) {
  const state = !configured
    ? {
        title: "尚未設定單一登入",
        description: "此環境尚未設定中央單一登入。公開網站仍可正常瀏覽。",
      }
    : identity?.state === "unavailable"
      ? {
          title: "暫時無法驗證身份",
          description: "成員工作區暫時無法驗證身份或讀取資料，請稍後再試；公開網站不受影響。",
        }
      : !identity
        ? { title: "請先登入", description: "請先登入以查看自己的行事曆與預約。", login: true }
        : !identity.member
          ? {
              title: "帳號尚未關聯成員檔案",
              description:
                "登入成功，但這個中央帳號尚未與網站成員檔案關聯。請由網站管理員完成關聯；不會依 email 自動認領。",
            }
          : null;
  if (!state) return <CalendarApp preloaded={preloaded} />;
  return (
    <Page width="wide">
      {state && (
        <EmptyState
          title={state.title}
          description={state.description}
          action={
            "login" in state && (
              <Button asChild>
                <a href={workspaceSignInPath("/workspace/calendar")}>前往登入</a>
              </Button>
            )
          }
        />
      )}
    </Page>
  );
}
