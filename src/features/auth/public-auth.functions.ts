import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity, hasWebsiteSession } from "./identity.server";

export const getPublicAuthStatus = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const signedIn = await hasWebsiteSession();
  if (!signedIn) return { signedIn, canEditContent: false };
  // Only decides whether to show an edit shortcut; the workspace checks again on its own.
  const identity = await currentIdentity().catch(() => null);
  return {
    signedIn,
    canEditContent:
      identity?.state === "authenticated" &&
      Boolean(identity.member) &&
      identity.roles.includes("admin"),
  };
});
