import { createFileRoute } from "@tanstack/react-router";
import { apiDocsPage } from "@/features/api/server/docs.server";

/** The API reference page for `/api/v1/openapi.json`; public and credential-free. */
export const Route = createFileRoute("/api/v1/docs")({
  server: { handlers: { GET: () => apiDocsPage() } },
});
