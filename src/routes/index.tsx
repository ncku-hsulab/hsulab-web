import { createFileRoute, redirect } from "@tanstack/react-router";
import { getPreferredLocale } from "../i18n/locale.functions";

// `/` has no content of its own; every public page lives under `/zh` or `/en`.
export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    throw redirect({ href: `/${await getPreferredLocale()}`, statusCode: 302 });
  },
});
