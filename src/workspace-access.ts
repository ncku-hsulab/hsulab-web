import { redirect } from "@tanstack/react-router";
import { getWorkspaceAccess } from "./workspace-access.functions";

export async function requireWorkspaceAccess(
  returnTo: string,
  level: "member" | "admin" = "member",
) {
  const result = await getWorkspaceAccess({ data: level });
  if (result === "allowed") return;
  if (result === "login")
    throw redirect({
      href: `/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
      reloadDocument: true,
    });
  throw redirect({ to: "/access", search: { reason: result } });
}
