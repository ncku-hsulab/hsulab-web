import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity } from "./identity.server";

export const getWorkspaceAccess = createServerFn({ method: "GET" })
  .validator(z.enum(["member", "admin"]))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const identity = await currentIdentity();
    if (!identity) return "login" as const;
    if (identity.state === "unavailable") return "unavailable" as const;
    if (!identity.member || (data === "admin" && !identity.roles.includes("admin")))
      return "forbidden" as const;
    return "allowed" as const;
  });
