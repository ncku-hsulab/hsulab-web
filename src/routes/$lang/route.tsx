import { createFileRoute, notFound, Outlet, redirect } from "@tanstack/react-router";
import { isLocale, legacySections, ogLocale } from "../../i18n/locales";

export const Route = createFileRoute("/$lang")({
  beforeLoad: ({ params, location }) => {
    if (isLocale(params.lang)) return { locale: params.lang };
    // Links from before language prefixes keep working.
    if ((legacySections as readonly string[]).includes(params.lang))
      throw redirect({ href: `/zh${location.href}`, statusCode: 301 });
    throw notFound();
  },
  head: ({ params }) =>
    isLocale(params.lang)
      ? { meta: [{ property: "og:locale", content: ogLocale[params.lang] }] }
      : {},
  component: Outlet,
});
