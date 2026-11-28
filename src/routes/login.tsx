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
      signedIn={signedIn}
      returnTo={returnTo}
      loginHref={`/auth/login?returnTo=${encodeURIComponent(returnTo)}`}
    />
  );
}
