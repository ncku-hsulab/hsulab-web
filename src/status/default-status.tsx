import { useLocation, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { StatusScreen } from "./status-screen";

export function NotFoundScreen() {
  const location = useLocation();
  return (
    <StatusScreen
      code="404"
      eyebrow="Page not found"
      title="找不到這個頁面"
      description="網址可能輸入錯誤，或內容已移動、下架。可以回到首頁，或搜尋網站內容。"
      detail={`ERR_NOT_FOUND · ${location.pathname}`}
      actions={[
        { label: "返回首頁", href: "/", primary: true },
        { label: "搜尋網站", href: "/search" },
      ]}
    />
  );
}

export function ErrorScreen({ reset }: ErrorComponentProps) {
  const router = useRouter();
  const location = useLocation();
  return (
    <StatusScreen
      code="500"
      eyebrow="Something went wrong"
      title="頁面暫時無法顯示"
      description="載入時發生錯誤，已經寫入的資料不受影響。請重新整理；若持續發生，請聯絡網站管理員。"
      detail={`ERR_RENDER · ${location.pathname}`}
      actions={[
        {
          label: "重新整理",
          primary: true,
          onClick: () => {
            reset();
            void router.invalidate();
          },
        },
        { label: "返回首頁", href: "/" },
      ]}
    />
  );
}
