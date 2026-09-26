import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { hasWebsiteSession } from "./identity.server";

export const getPublicAuthStatus = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  return { signedIn: await hasWebsiteSession() };
});
