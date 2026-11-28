import { createFileRoute } from "@tanstack/react-router";
import { getRequestIP } from "@tanstack/react-start/server";
import { apiV1Response } from "@/features/api/server/dispatch.server";

/**
 * The versioned website API (`/api/v1/*`, contract in features/api/lib/contract.ts).
 * Bearer-only: cookies are never read here. Per-client limits key on the address the server
 * observed (Request.ip, set by deploy/server.mjs), never on X-Forwarded-For.
 */
export const Route = createFileRoute("/api/v1/$")({
  server: {
    handlers: {
      ANY: ({ request }) => apiV1Response(request, getRequestIP()),
    },
  },
});
