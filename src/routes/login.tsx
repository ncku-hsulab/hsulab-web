import { createFileRoute } from "@tanstack/react-router";
import { getPublicAuthStatus } from "../public-auth.functions";
import { StatusScreen } from "../status/status-screen";

function safePath(value: unknown) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/workspace";
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { returnTo: string } => ({
    returnTo: safePath(search.returnTo),
  }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({
    meta: [{ title: "登入 — HsuLab" }, { name: "robots", content: "noindex" }],
  }),
  loader: () => getPublicAuthStatus(),
  component: Login,
});

function Login() {
  const { returnTo } = Route.useSearch();
  const { signedIn } = Route.useLoaderData();
  const target = `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
  return signedIn ? (
    <StatusScreen
      code="HI"
      title="你已經登入"
      description="可以直接進入網站管理；若要切換帳號，請先到單一入口登出。"
      actions={[
        { label: "前往網站管理", href: returnTo, primary: true },
        { label: "返回公開網站", href: "/" },
      ]}
    />
  ) : (
    <StatusScreen
      code="LOGIN"
      title="登入 HsuLab 網站管理"
      description="使用 HsuLab 單一入口登入（Passkey 或電子郵件驗證碼）。如果已經在單一入口登入，會直接回到這裡繼續。"
      detail="SSO · HsuLab Identity"
      actions={[
        { label: "使用單一入口登入", href: target, primary: true },
        { label: "返回公開網站", href: "/" },
      ]}
    />
  );
}
