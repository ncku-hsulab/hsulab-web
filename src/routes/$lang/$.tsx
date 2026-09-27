import { createFileRoute, notFound } from "@tanstack/react-router";

// Unknown paths inside a language; legacy paths are redirected by the `$lang` layout.
export const Route = createFileRoute("/$lang/$")({
  beforeLoad: () => {
    throw notFound();
  },
});
