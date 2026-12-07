import { createFileRoute, redirect } from "@tanstack/react-router";
import { movedDocUrl } from "@/features/docs/links";

/** 說明 moved to the docs site: the old address answers 301 there (and redirects in the app). */
const permanent = () =>
  new Response(null, {
    status: 301,
    headers: { location: movedDocUrl(), "cache-control": "public, max-age=86400" },
  });

export const Route = createFileRoute("/workspace/docs/")({
  server: { handlers: { GET: permanent, HEAD: permanent } },
  beforeLoad: () => {
    throw redirect({ href: movedDocUrl(), statusCode: 301 });
  },
});
