import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceSignInPage } from "@/features/auth/pages/workspace-sign-in-page";
import { safeReturnPath } from "@/features/auth/lib/return-path";
import { isPopupNonce } from "@/features/auth/lib/sign-in-path";
import { workspaceAppHead } from "@/features/workspace/lib/app-head";

type Search = { returnTo: string; signedOut?: 1; done?: string };

export const Route = createFileRoute("/workspace_/sign-in")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    returnTo: safeReturnPath(search.returnTo),
    ...(search.signedOut === 1 || search.signedOut === "1" ? { signedOut: 1 as const } : {}),
    ...(isPopupNonce(search.done) ? { done: search.done } : {}),
  }),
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
    <WorkspaceSignInPage returnTo={returnTo} signedOut={signedOut === 1} done={done ?? null} />
  );
}
