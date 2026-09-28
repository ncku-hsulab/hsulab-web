import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/workspace-access";
import { WorkspaceCalendar } from "@/features/booking/calendar/workspace-calendar";
import { Button } from "@/shared/ui/button";
import { EmptyState, Page } from "@/features/workspace/shell/page";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/calendar")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/calendar", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "行事曆與預約 — HsuLab 網站管理" }] }),
  component: CalendarPage,
});

function CalendarPage() {
  const { identity, configured } = layout.useLoaderData();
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
  if (!state) return <WorkspaceCalendar />;
  return (
    <Page width="wide">
      {state && (
        <EmptyState
          title={state.title}
          description={state.description}
          action={
            "login" in state && (
              <Button asChild>
                <a href="/auth/login?returnTo=%2Fworkspace%2Fcalendar">前往登入</a>
              </Button>
            )
          }
        />
      )}
    </Page>
  );
}
