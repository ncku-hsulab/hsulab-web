import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  useLocation,
  useParams,
} from "@tanstack/react-router";
import { htmlLang, isLocale, siteLocales, type SiteLocale } from "@/lib/i18n/locales";
import { languageAlternates } from "@/lib/i18n/seo";
import homeCss from "@/features/home/styles/home.css?url";
import publicCss from "@/features/site/styles/public.css?url";
import logoCss from "@/features/brand/styles/logo.css?url";
import logoFont from "@/features/brand/assets/barlow-condensed-latin-800.woff2?url";
import { getRootConfig } from "@/features/site/server/public-origin.functions";
import { jsonLd } from "@/features/site/lib/structured-data";
import { defaultShareImage, SITE_NAME, shareImageMeta } from "@/features/site/lib/share-meta";
import { labStructuredData } from "@/features/site/lib/lab-identity";
import { resolveSiteSeo } from "@/features/site/lib/site-seo";
import { AnalyticsFilter } from "@/features/analytics/components/analytics-filter";
import { CookieNotice } from "@/features/analytics/components/cookie-notice";
import { LinkTracking } from "@/features/analytics/components/link-tracking";
import { isUntrackedPath, trackerScript } from "@/features/analytics/lib/tracker";
import { SiteNavigation } from "@/app/components/site-navigation";
import { markDataUri } from "@/features/brand/lib/mark";
import { HOME_INTRO_SCRIPT } from "@/features/home/lib/intro-lifecycle";
import { useState } from "react";
import { useKeyboardViewport } from "@/hooks/use-keyboard-viewport";

const favicon = markDataUri("light");

export const Route = createRootRoute({
  loader: () => getRootConfig(),
  head: ({ loaderData: config, matches }) => {
    const loaderData = config?.origin;
    const pathname = matches.at(-1)?.pathname;
    // The workspace ships its own Tailwind stylesheet; public CSS would override its layers.
    const inWorkspace = /^\/workspace(?:\/|$)/.test(pathname ?? "");
    // Section landing pages; detail pages declare their own canonical URL.
    const publicPath =
      matches.length > 1 &&
      pathname &&
      /^\/(?:zh|en)(?:\/(?:research|publications|news|blogs|blogs\/series|members|brand))?\/?$/.test(
        pathname,
      )
        ? pathname.replace(/\/$/, "")
        : null;
    const canonical = loaderData && publicPath ? `${loaderData}${publicPath}` : null;
    // Pages whose content exists in fewer languages (a post, a custom page) say so in their
    // loader data; a fallback page in the other language gets no alternates at all.
    const localized =
      pathname && /^\/(?:zh|en)(?:\/|$)/.test(pathname) ? pathname.replace(/\/$/, "") : null;
    const pageLocales = [...matches]
      .reverse()
      .map(
        (match) =>
          (match.loaderData as { availableLocales?: SiteLocale[] } | undefined)?.availableLocales,
      )
      .find(Array.isArray);
    const current = localized?.slice(1, 3) as SiteLocale | undefined;
    const alternates =
      loaderData && localized && (!pageLocales || (current && pageLocales.includes(current)))
        ? languageAlternates(localized, pageLocales ?? siteLocales).map(({ hrefLang, path }) => ({
            rel: "alternate",
            hrefLang,
            href: `${loaderData}${path}`,
          }))
        : [];
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
        { name: "theme-color", content: "#0b0d0b" },
        { property: "og:site_name", content: SITE_NAME },
        // Pages with their own picture (a member portrait) replace every image tag.
        ...(loaderData
          ? shareImageMeta(
              defaultShareImage(loaderData, config.seo.shareImage),
              "summary_large_image",
            )
          : []),
        ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      ],
      links: [
        { rel: "icon", type: "image/svg+xml", href: favicon },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        // Every page shows the logo, the workspace included.
        { rel: "stylesheet", href: logoCss },
        {
          rel: "preload",
          as: "font",
          type: "font/woff2",
          href: logoFont,
          crossOrigin: "anonymous",
        },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;900&family=DM+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=Noto+Sans+TC:wght@400;500;600;700;800&display=swap",
        },
        ...(inWorkspace
          ? []
          : [
              { rel: "stylesheet", href: homeCss },
              { rel: "stylesheet", href: publicCss },
            ]),
        ...(canonical ? [{ rel: "canonical", href: canonical }] : []),
        ...alternates,
      ],
      scripts:
        canonical && publicPath && /^\/(?:zh|en)$/.test(publicPath)
          ? labStructuredData(
              publicPath === "/en" ? "en" : "zh",
              canonical,
              // The square mark (public/brand, from brand:export); a banner is a poor logo.
              `${loaderData}/brand/hsulab-mark-on-light.png`,
              (config?.seo ?? resolveSiteSeo(null)).affiliation,
            ).map((value) => ({ type: "application/ld+json", children: jsonLd(value) }))
          : [],
    };
  },
  component: Root,
});

function Root() {
  const { lang } = useParams({ strict: false }) as { lang?: string };
  const { tracker } = Route.useLoaderData() ?? {};
  const pathname = useLocation({ select: (location) => location.pathname });
  // Decided once per document, so client navigation never adds or removes the tag.
  const [trackDocument] = useState(() => !isUntrackedPath(pathname));
  // Every sheet and dialog rides on the software keyboard (lib/keyboard-viewport). The
  // workspace's shell keeps the shared package's own copy on instead.
  useKeyboardViewport(!/^\/workspace(?:\/|$)/.test(pathname));
  return (
    // The head script adds classes to <html> before hydration.
    <html lang={isLocale(lang) ? htmlLang[lang] : "zh-Hant"} suppressHydrationWarning>
      <head>
        {/* oxlint-disable-next-line react/no-danger -- a constant, no user input */}
        <script dangerouslySetInnerHTML={{ __html: HOME_INTRO_SCRIPT }} />
        <HeadContent />
        {/* Rendered by React rather than head(), whose client-side script injection could start
            a second tracker. A document opened on a private path never loads it, and
            <AnalyticsFilter /> drops private views reached by client navigation. */}
        {tracker && trackDocument && <script {...trackerScript(tracker)} />}
      </head>
      <body>
        <Outlet />
        <SiteNavigation />
        <AnalyticsFilter />
        {tracker && trackDocument && <LinkTracking />}
        {tracker && trackDocument && !isUntrackedPath(pathname) && <CookieNotice />}
        <Scripts />
      </body>
    </html>
  );
}
