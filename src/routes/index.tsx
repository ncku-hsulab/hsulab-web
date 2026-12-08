import { createFileRoute, redirect } from "@tanstack/react-router";
import { getPreferredLocale } from "@/lib/i18n/locale.functions";
import { negotiatedRedirectHeaders } from "@/lib/i18n/seo";
import { SIGNED_OUT_STATE, signedOutPath } from "@/features/auth/lib/sign-in-path";

// `/` has no content of its own; it sends each visitor to their language (also x-default).
// Sign-outs that began before the workspace's post-logout address moved to /workspace/sign-in
// still come back here with the workspace's `state`: those go on to the sign-in page (已登出).
export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { state?: string } =>
    search.state === SIGNED_OUT_STATE ? { state: SIGNED_OUT_STATE } : {},
  beforeLoad: async ({ search }) => {
    if (search.state === SIGNED_OUT_STATE)
      throw redirect({
        href: signedOutPath,
        statusCode: 303,
        headers: { "Cache-Control": "no-store" },
      });
    throw redirect({
      href: `/${await getPreferredLocale()}`,
      statusCode: 302,
      headers: negotiatedRedirectHeaders,
    });
  },
});
