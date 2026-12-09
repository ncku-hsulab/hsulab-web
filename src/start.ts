import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { refreshAfterWrite } from "@/app/router-refresh";
import { stableFunctionErrors } from "@/server/function-errors";
import { contentSecurityPolicy } from "@/server/content-security-policy.server";
import { newCspNonce, runWithCspNonce } from "@/app/csp-nonce";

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

/**
 * Page requests get a fresh nonce: the policy header names it and the router puts it on every
 * inline script it writes while rendering this request (see getRouter).
 */
const documentPolicy = createMiddleware({ type: "request" }).server(async ({ next, request }) => {
  const accept = request.headers.get("accept") ?? "";
  const document =
    request.headers.get("sec-fetch-dest") === "document" || accept.includes("text/html");
  if (!document) return next();
  const nonce = newCspNonce();
  setResponseHeader("Content-Security-Policy", contentSecurityPolicy(nonce));
  return runWithCspNonce(nonce, () => next());
});

export const startInstance = createStart(() => ({
  requestMiddleware: [documentPolicy, csrfMiddleware],
  // Outermost first: every server function failure is made stable (see function-errors.ts).
  functionMiddleware: [stableFunctionErrors, refreshLoadersAfterWrite],
}));
