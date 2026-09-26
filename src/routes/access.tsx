import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/access")({
  validateSearch: (search: Record<string, unknown>) => ({
    reason: search.reason === "unavailable" ? "unavailable" : "forbidden",
  }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "存取狀態 — HsuLab" }, { name: "robots", content: "noindex" }] }),
  component: Access,
});
function Access() {
  const { reason } = Route.useSearch();
  return (
    <main className="inner-main">
      <h1>{reason === "unavailable" ? "暫時無法驗證登入" : "目前無法存取此頁面"}</h1>
      <p>
        {reason === "unavailable"
          ? "登入服務暫時無法連線，請稍後再試。"
          : "請聯絡管理員確認成員綁定與權限。"}
      </p>
      <Link to="/">返回公開網站</Link>
    </main>
  );
}
