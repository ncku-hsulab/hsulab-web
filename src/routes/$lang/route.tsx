import { createFileRoute, notFound, Outlet, redirect } from "@tanstack/react-router";
import { getPreferredLocale } from "@/lib/i18n/locale.functions";
import { isLocale, neutralSections, ogLocale, siteLocales } from "@/lib/i18n/locales";
import { negotiatedRedirectHeaders } from "@/lib/i18n/seo";

export const Route = createFileRoute("/$lang")({
  beforeLoad: async ({ params, location }) => {
    if (isLocale(params.lang)) return { locale: params.lang };
    // Language-neutral addresses (the x-default targets) go to the visitor's language.
    if ((neutralSections as readonly string[]).includes(params.lang))
      throw redirect({
        href: `/${await getPreferredLocale()}${location.href}`,
        statusCode: 302,
        headers: negotiatedRedirectHeaders,
      });
    throw notFound();
  },
  head: ({ params }) =>
    isLocale(params.lang)
      ? {
          meta: [
            { property: "og:locale", content: ogLocale[params.lang] },
            ...siteLocales
              .filter((locale) => locale !== params.lang)
              .map((locale) => ({ property: "og:locale:alternate", content: ogLocale[locale] })),
          ],
        }
      : {},
  component: Outlet,
});
