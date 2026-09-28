import { createFileRoute } from "@tanstack/react-router";
import { getPublicAuthStatus } from "@/features/auth/server/public-auth.functions";
import { LoginScreen } from "@/features/auth/pages/login-page";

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
  return (
    <LoginScreen
      signedIn={signedIn}
      returnTo={returnTo}
      loginHref={`/auth/login?returnTo=${encodeURIComponent(returnTo)}`}
    />
  );
}
