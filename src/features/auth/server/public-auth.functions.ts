import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity, hasWebsiteSession } from "./identity.server";
import { identityLevel } from "./permissions.server";
import { hasLevel } from "@/features/auth/lib/website-level";

export const getPublicAuthStatus = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const signedIn = await hasWebsiteSession();
  if (!signedIn) return { signedIn, canEditContent: false };
  // Only decides whether to show an edit shortcut; the workspace checks again on its own.
  const identity = await currentIdentity().catch(() => null);
  return {
    signedIn,
    // Editors may edit any content; members are checked per post (see getPostEditAccess).
    canEditContent: hasLevel(identityLevel(identity ?? null), "editor"),
  };
});
