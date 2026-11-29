import { createFileRoute } from "@tanstack/react-router";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { LoginPage } from "@/features/auth/pages/login-page";
import { safeReturnPath } from "@/features/auth/lib/return-path";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { returnTo: string } => ({
    returnTo: safeReturnPath(search.returnTo),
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
  return (
    <LoginPage
      title={signedIn ? "你已登入" : "登入網站管理"}
      note={
        signedIn
          ? "可以直接進入網站管理；要切換帳號，先在網站管理登出即可。"
          : "使用 HsuLab 單一入口帳號登入。"
      }
      action={
        signedIn
          ? { label: "進入網站管理", href: returnTo }
          : {
              label: "以 HsuLab 帳號登入",
              href: `/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
            }
      }
    />
  );
}
