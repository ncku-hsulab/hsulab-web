import { redirect } from "@tanstack/react-router";
import { getWorkspaceAccess } from "@/features/auth/server/workspace-access.functions";

export async function requireWorkspaceAccess(
  returnTo: string,
  level: "member" | "admin" = "member",
) {
  const result = await getWorkspaceAccess({ data: level });
  if (result === "allowed") return;
  // Route `headers()` do not apply to redirects, so private caching is set here.
  const headers = { "Cache-Control": "private, no-store" };
  if (result === "login")
    throw redirect({
      href: `/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
      reloadDocument: true,
      headers,
    });
  throw redirect({ to: "/access", search: { reason: result }, headers });
}
