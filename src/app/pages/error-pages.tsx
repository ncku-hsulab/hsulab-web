import { useLocation, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { StatusScreen, type StatusAction } from "@/app/components/status-screen";

/** Pages of the workspace (an installed app) lead back into it, not to the public site. */
const inWorkspace = (pathname: string) =>
  pathname === "/workspace" || pathname.startsWith("/workspace/");
const workspaceHome = { href: "/workspace", label: "HsuLab 網站管理，回到總覽" };

export function NotFoundScreen() {
  const location = useLocation();
  const workspace = inWorkspace(location.pathname);
  return (
    <StatusScreen
      code="404"
      title="找不到這個頁面"
      description={
        workspace
          ? "網址可能輸入錯誤，或頁面已移動。"
          : "網址可能輸入錯誤，或內容已移動、下架。可以回到首頁，或搜尋網站內容。"
      }
      detail={`ERR_NOT_FOUND · ${location.pathname}`}
      home={workspace ? workspaceHome : undefined}
      actions={
        workspace
          ? [{ label: "回到網站管理", href: "/workspace", primary: true }]
          : [
              { label: "返回首頁", href: "/", primary: true },
              { label: "搜尋網站", href: "/search" },
            ]
      }
    />
  );
}

export function ErrorScreen({ reset }: ErrorComponentProps) {
  const router = useRouter();
  const location = useLocation();
  const workspace = inWorkspace(location.pathname);
  const back: StatusAction = workspace
    ? { label: "回到網站管理", href: "/workspace" }
    : { label: "返回首頁", href: "/" };
  return (
    <StatusScreen
      code="500"
      title="頁面暫時無法顯示"
      description="載入時發生錯誤，已經寫入的資料不受影響。請重新整理；若持續發生，請聯絡網站管理員。"
      detail={`ERR_RENDER · ${location.pathname}`}
      home={workspace ? workspaceHome : undefined}
      actions={[
        {
          label: "重新整理",
          primary: true,
          onClick: () => {
            reset();
            void router.invalidate();
          },
        },
        back,
      ]}
    />
  );
}
