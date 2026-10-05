import { redirect } from "@tanstack/react-router";
import { getWorkspaceAccess } from "@/features/auth/server/workspace-access.functions";

type Access = Awaited<ReturnType<typeof getWorkspaceAccess>>;

// The layout and each page both guard a navigation; in the browser they share one request,
// and a granted level is reused briefly so tab switches add no round trip. Refusals are
// never cached, server renders always ask afresh, signing out reloads the document, and
// the data requests themselves are authorized on the server regardless of this hint.
const reuseFor = 30_000;
let shared: { at: number; access: Promise<Access> } | null = null;

function readAccess(): Promise<Access> {
  if (typeof window === "undefined") return getWorkspaceAccess();
  if (shared && Date.now() - shared.at < reuseFor) return shared.access;
  const access = getWorkspaceAccess();
  const entry = { at: Date.now(), access };
  shared = entry;
  access.then(
    (result) => {
      if ((result !== "member" && result !== "admin") || shared !== entry) shared = null;
    },
    () => {
      if (shared === entry) shared = null;
    },
  );
  return access;
}

export async function requireWorkspaceAccess(
  returnTo: string,
  level: "member" | "admin" = "member",
) {
  const result = await readAccess();
  if (result === "admin" || (result === "member" && level === "member")) return;
  // Route `headers()` do not apply to redirects, so private caching is set here.
  const headers = { "Cache-Control": "private, no-store" };
  if (result === "login")
    throw redirect({
      href: `/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
      reloadDocument: true,
      headers,
    });
  throw redirect({
    to: "/access",
    search: { reason: result === "member" ? "forbidden" : result },
    headers,
  });
}
