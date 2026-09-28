import { createFileRoute, notFound, Outlet, redirect } from "@tanstack/react-router";
import { getPreferredLocale } from "@/shared/i18n/locale.functions";
import { isLocale, legacySections, ogLocale, siteLocales } from "@/shared/i18n/locales";
import { negotiatedRedirectHeaders } from "@/shared/i18n/seo";

export const Route = createFileRoute("/$lang")({
  beforeLoad: async ({ params, location }) => {
    if (isLocale(params.lang)) return { locale: params.lang };
    // Addresses without a language (old links, x-default) go to the visitor's language.
    if ((legacySections as readonly string[]).includes(params.lang))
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
