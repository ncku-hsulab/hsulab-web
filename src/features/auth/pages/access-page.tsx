import { portalUrl } from "@/features/auth/lib/portal-link";
import { StatusScreen, type StatusAction } from "@/app/components/status-screen";

export type Reason = "forbidden" | "unavailable" | "login-failed";

export const login = "/auth/login?returnTo=%2Fworkspace";

export const home: StatusAction = { label: "返回公開網站", href: "/" };

/** Why the workspace could not be opened, with the way forward. */
export function AccessPage({ reason }: { reason: Reason }) {
  if (reason === "unavailable")
    return (
      <StatusScreen
        code="503"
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
        title="登入沒有完成"
        description="驗證回應無效或登入流程已過期。請重新登入；若再次失敗，請聯絡網站管理員。"
        detail="ERR_AUTH_CALLBACK · /auth/callback"
        actions={[{ label: "重新登入", href: login, primary: true }, home]}
      />
    );
  return (
    <StatusScreen
      code="403"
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
