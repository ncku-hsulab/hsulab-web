import { createFileRoute, redirect } from "@tanstack/react-router";
import { movedDocUrl } from "@/features/docs/links";

/** A 說明 topic moved to the docs site: 301 to it by its stable id; `#段落` stays with the browser. */
const permanent = ({ params }: { params: { topic: string } }) =>
  new Response(null, {
    status: 301,
    headers: { location: movedDocUrl(params.topic), "cache-control": "public, max-age=86400" },
  });

export const Route = createFileRoute("/workspace/docs/$topic")({
  server: { handlers: { GET: permanent, HEAD: permanent } },
  beforeLoad: ({ params }) => {
    throw redirect({ href: movedDocUrl(params.topic), statusCode: 301 });
  },
});
