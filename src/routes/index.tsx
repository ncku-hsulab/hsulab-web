import { createFileRoute, redirect } from "@tanstack/react-router";
import { getPreferredLocale } from "@/shared/i18n/locale.functions";
import { negotiatedRedirectHeaders } from "@/shared/i18n/seo";

// `/` has no content of its own; it sends each visitor to their language (also x-default).
export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    throw redirect({
      href: `/${await getPreferredLocale()}`,
      statusCode: 302,
      headers: negotiatedRedirectHeaders,
    });
  },
});
