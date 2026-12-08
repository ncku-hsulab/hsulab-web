import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceSignInPage } from "@/features/auth/pages/workspace-sign-in-page";
import { parseSignInSearch, type SignInSearch } from "@/features/auth/lib/sign-in-path";
import { workspaceAppHead } from "@/features/workspace/lib/app-head";

export const Route = createFileRoute("/workspace_/sign-in")({
  validateSearch: (search: Record<string, unknown>): SignInSearch => parseSignInSearch(search),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => {
    const app = workspaceAppHead();
    return {
      meta: [
        { title: "登入 — HsuLab 網站管理" },
        { name: "robots", content: "noindex" },
        ...app.meta,
      ],
      links: app.links,
    };
  },
  component: SignIn,
});

function SignIn() {
  const { returnTo, signedOut, done } = Route.useSearch();
  return (
    <WorkspaceSignInPage returnTo={returnTo} signedOut={signedOut === true} done={done ?? null} />
  );
}
