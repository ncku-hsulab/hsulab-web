import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { refreshAfterWrite } from "@/app/router-refresh";
import { stableFunctionErrors } from "@/server/function-errors";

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

// Start adds this by default only while src/start.ts does not exist; server functions are
// same-origin RPC endpoints and must refuse cross-site requests.
const csrfMiddleware = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" });

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
  // Outermost first: every server function failure is made stable (see function-errors.ts).
  functionMiddleware: [stableFunctionErrors, refreshLoadersAfterWrite],
}));
