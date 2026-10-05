import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity } from "./identity.server";

/**
 * The caller's workspace level, so the layout and the page share one check per navigation.
 * This only steers redirects; every server function still authorizes its own request.
 */
export const getWorkspaceAccess = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  if (!identity) return "login" as const;
  if (identity.state === "unavailable") return "unavailable" as const;
  if (!identity.member) return "forbidden" as const;
  return identity.roles.includes("admin") ? ("admin" as const) : ("member" as const);
});
