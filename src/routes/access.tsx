import { createFileRoute } from "@tanstack/react-router";
import { portalUrl } from "../portal-link";
import { StatusScreen, type StatusAction } from "../status/status-screen";

type Reason = "forbidden" | "unavailable" | "login-failed";

export const Route = createFileRoute("/access")({
  validateSearch: (search: Record<string, unknown>): { reason: Reason } => ({
    reason:
      search.reason === "unavailable" || search.reason === "login-failed"
        ? search.reason
        : "forbidden",
  }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "存取狀態 — HsuLab" }, { name: "robots", content: "noindex" }] }),
  component: Access,
});

const login = "/auth/login?returnTo=%2Fworkspace";
const home: StatusAction = { label: "返回公開網站", href: "/" };

function Access() {
  const { reason } = Route.useSearch();
  if (reason === "unavailable")
    return (
      <StatusScreen
        code="503"
        eyebrow="Sign-in unavailable"
        title="暫時無法驗證登入"
        description="登入服務暫時無法連線，請稍後再試；公開網站不受影響。"
        detail="ERR_AUTH_UNAVAILABLE · /workspace"
        actions={[{ label: "重新嘗試登入", href: login, primary: true }, home]}
      />
    );
  if (reason === "login-failed")
    return (
      <StatusScreen
        code="401"
        eyebrow="Sign-in interrupted"
        title="登入沒有完成"
        description="登入流程已過期或被中斷（例如停留太久、重新整理或返回上一頁）。重新登入一次即可。"
        detail="ERR_AUTH_CALLBACK · /auth/callback"
        actions={[{ label: "重新登入", href: login, primary: true }, home]}
      />
    );
  return (
    <StatusScreen
      code="403"
      eyebrow="Access restricted"
      title="目前無法存取此頁面"
      description="你的單一入口帳號尚未綁定實驗室成員，或沒有這個頁面的權限。請聯絡網站管理員確認成員綁定與權限。"
      detail="ERR_ACCESS_FORBIDDEN · /workspace"
      actions={[
        home,
        { label: "以其他帳號登入", href: login },
        ...(portalUrl ? [{ label: "前往單一入口", href: portalUrl, primary: true }] : []),
      ]}
    />
  );
}
