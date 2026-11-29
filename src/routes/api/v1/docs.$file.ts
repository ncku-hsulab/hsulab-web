import { createFileRoute } from "@tanstack/react-router";
import { apiDocsAsset } from "@/features/api/server/docs.server";

/** The API reference page's own scripts (`init.js` and the versioned Scalar bundle). */
export const Route = createFileRoute("/api/v1/docs/$file")({
  server: { handlers: { GET: ({ request }) => apiDocsAsset(request) } },
});
