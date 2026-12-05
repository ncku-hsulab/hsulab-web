import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { readSetupFacts } from "./getting-started.server";

/** The signed-in member's 開始使用 facts; the member comes from the verified session only. */
export const getSetupFactsFn = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  if (identity?.state !== "authenticated" || !identity.member) return null;
  return readSetupFacts(identity.member.id);
});
