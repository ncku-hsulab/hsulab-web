import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { readWorkspaceBadges } from "./workspace-badges.server";

export const getWorkspaceBadges = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  if (identity?.state === "unavailable") throw new Error("Workspace badge counts unavailable");
  if (identity?.state !== "authenticated" || !identity.member) return null;
  return readWorkspaceBadges(identity.member.id, identityLevel(identity));
});
