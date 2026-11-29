import { redirect } from "@tanstack/react-router";
import { getWorkspaceAccess } from "@/features/auth/server/workspace-access.functions";
import { hasLevel, type WebsiteLevel } from "@/features/auth/lib/website-level";
import { workspaceSignInPath } from "@/features/auth/lib/sign-in-path";

type Access = Awaited<ReturnType<typeof getWorkspaceAccess>>;

// The layout and each page both guard a navigation; in the browser they share one request,
// and a granted level is reused briefly so tab switches add no round trip. Refusals are
// never cached, server renders always ask afresh, signing out reloads the document, and
// the data requests themselves are authorized on the server regardless of this hint.
const reuseFor = 30_000;
let shared: { at: number; access: Promise<Access> } | null = null;

const isLevel = (result: Access): result is WebsiteLevel =>
  result === "member" || result === "editor" || result === "admin";

function readAccess(): Promise<Access> {
  if (typeof window === "undefined") return getWorkspaceAccess();
  if (shared && Date.now() - shared.at < reuseFor) return shared.access;
  const access = getWorkspaceAccess();
  const entry = { at: Date.now(), access };
  shared = entry;
  access.then(
    (result) => {
      if (!isLevel(result) || shared !== entry) shared = null;
    },
    () => {
      if (shared === entry) shared = null;
    },
  );
  return access;
}

export async function requireWorkspaceAccess(returnTo: string, level: WebsiteLevel = "member") {
  const result = await readAccess();
  if (isLevel(result) && hasLevel(result, level)) return;
  // Route `headers()` do not apply to redirects, so private caching is set here.
  const headers = { "Cache-Control": "private, no-store" };
  if (result === "login") throw redirect({ href: workspaceSignInPath(returnTo), headers });
  throw redirect({
    to: "/workspace/access",
    search: { reason: isLevel(result) ? "forbidden" : result },
    headers,
  });
}
