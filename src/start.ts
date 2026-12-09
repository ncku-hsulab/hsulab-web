import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { getCookie, getRequestIP, setResponseHeader } from "@tanstack/react-start/server";
import { refreshAfterWrite } from "@/app/router-refresh";
import { stableFunctionErrors } from "@/server/function-errors";
import { contentSecurityPolicy } from "@/server/content-security-policy.server";
import {
  callerKey,
  routeBucket,
  serverFunctionBucket,
  takeWrite,
} from "@/server/write-limits.server";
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

/**
 * Every POST server function counts against a write limit (write-limits.server.ts): loose for
 * normal writes, strict for the few that mail or push. Client addresses come from Request.ip,
 * which deploy/server.mjs sets; never from a header the client chose.
 */
const writeRateLimit = createMiddleware({ type: "function" }).server(
  async ({ next, method, serverFnMeta }) => {
    if (method === "POST") {
      const address = getRequestIP();
      const wait = takeWrite(
        serverFunctionBucket(serverFnMeta.name),
        callerKey(getCookie, address),
        address,
      );
      if (wait) {
        setResponseHeader("Retry-After", String(wait));
        throw new Error("RATE_LIMIT");
      }
    }
    return next();
  },
);

/** The server routes that change state (routeLimits): sign-in is strict, the rest loose. */
const routeWriteLimit = createMiddleware({ type: "request" }).server(
  async ({ next, request, pathname, handlerType }) => {
    const bucket = handlerType === "router" ? routeBucket(pathname, request.method) : null;
    if (bucket) {
      const address = getRequestIP();
      const wait = takeWrite(bucket, callerKey(getCookie, address), address);
      if (wait) {
        const headers = { "retry-after": String(wait), "cache-control": "no-store" };
        // A sign-in is a page navigation: it lands on the existing 暫時無法使用 page.
        return bucket === "signIn"
          ? new Response(null, {
              status: 303,
              headers: { ...headers, location: "/workspace/access?reason=unavailable" },
            })
          : new Response("Too Many Requests", { status: 429, headers });
      }
    }
    return next();
  },
);

export const startInstance = createStart(() => ({
  requestMiddleware: [documentPolicy, csrfMiddleware, routeWriteLimit],
  // Outermost first: every server function failure is made stable (see function-errors.ts).
  functionMiddleware: [stableFunctionErrors, writeRateLimit, refreshLoadersAfterWrite],
}));
