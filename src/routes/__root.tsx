import { createRootRoute, HeadContent, Outlet, Scripts, useParams } from "@tanstack/react-router";
import { htmlLang, isLocale, siteLocales, type SiteLocale } from "@/lib/i18n/locales";
import { languageAlternates } from "@/lib/i18n/seo";
import homeCss from "@/features/home/styles/home.css?url";
import publicCss from "@/features/site/styles/public.css?url";
import logoCss from "@/features/brand/styles/logo.css?url";
import { getPublicOrigin } from "@/features/site/server/public-origin.functions";
import { jsonLd } from "@/features/site/lib/structured-data";
import { PageViewTracker } from "@/features/site/components/page-view-tracker";
import { SiteNavigation } from "@/app/components/site-navigation";
import { markDataUri } from "@/features/brand/lib/mark";

// Runs before the first paint of a full page load (never on in-site navigation): the
// homepage intro plays only then, so its dark overlay can show from the first frame without
// ever flashing when you navigate back to the homepage.
const introScript = `(function(){if(/^\\/(zh|en)\\/?$/.test(location.pathname)&&!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("intro")})()`;
const favicon = markDataUri("light");

export const Route = createRootRoute({
  loader: () => getPublicOrigin(),
  head: ({ loaderData, matches }) => {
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
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "theme-color", content: "#0b0d0b" },
        ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      ],
      links: [
        { rel: "icon", type: "image/svg+xml", href: favicon },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        // Every page shows the logo, the workspace included.
        { rel: "stylesheet", href: logoCss },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800;900&family=Barlow+Semi+Condensed:wght@700&family=DM+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=Noto+Sans+TC:wght@400;500;600;700;800&display=swap",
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
          ? [
              {
                type: "application/ld+json",
                children: jsonLd({
                  "@context": "https://schema.org",
                  "@type": "Organization",
                  name: "HsuLab",
                  url: canonical,
                }),
              },
            ]
          : [],
    };
  },
  component: Root,
});

function Root() {
  const { lang } = useParams({ strict: false }) as { lang?: string };
  return (
    // The head script adds classes to <html> before hydration.
    <html lang={isLocale(lang) ? htmlLang[lang] : "zh-Hant"} suppressHydrationWarning>
      <head>
        {/* oxlint-disable-next-line react/no-danger -- a constant, no user input */}
        <script dangerouslySetInnerHTML={{ __html: introScript }} />
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <SiteNavigation />
        <PageViewTracker />
        <Scripts />
      </body>
    </html>
  );
}
