import { createMiddleware, createStart } from "@tanstack/react-start";
import { refreshAfterWrite } from "@/app/router-refresh";

/**
 * Every write (POST server function not marked with readOnlyRequest) refreshes the router's loader data before the caller
 * continues, so pages never reopen with data from before the save.
 */
const refreshLoadersAfterWrite = createMiddleware({ type: "function" }).client(
  async ({ next, method }) => {
    const result = await next();
    const readOnly = (result.context as { readOnly?: boolean } | undefined)?.readOnly;
    if (method === "POST" && !readOnly) await refreshAfterWrite();
    return result;
  },
);

export const startInstance = createStart(() => ({
  functionMiddleware: [refreshLoadersAfterWrite],
}));
