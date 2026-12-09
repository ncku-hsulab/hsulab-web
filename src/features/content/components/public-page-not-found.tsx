import { StatusScreen } from "@/app/components/status-screen";
import { useI18n } from "@/lib/i18n/use-i18n";

/**
 * A page that is missing, or internal and seen by someone who is not signed in. Both answer
 * with this same screen and a 404, so the response does not show which pages exist. Signed-in
 * visitors who cannot see a page get the plain not-found screen (no sign-in offer).
 */
export function PublicPageNotFound({ signInHref }: { signInHref?: string }) {
  const { t, path } = useI18n();
  return (
    <StatusScreen
      code="404"
      title={t.pages.notFoundTitle}
      description={signInHref ? t.pages.signInDescription : t.pages.unavailable}
      home={{ href: path("/"), label: t.site.homeLabel }}
      actions={
        signInHref
          ? [{ label: t.pages.signIn, href: signInHref, primary: true }]
          : [{ label: t.pages.home, href: path("/") }]
      }
    />
  );
}
