import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import homeCss from "../experience.css?url";
import publicCss from "../public.css?url";
import { getPublicOrigin } from "../public-origin.functions";
import { jsonLd } from "../structured-data";
import { PageViewTracker } from "../page-view-tracker";
import { SiteNavigation } from "../site-navigation";

export const Route = createRootRoute({
  loader: () => getPublicOrigin(),
  head: ({ loaderData, matches }) => {
    const pathname = matches.at(-1)?.pathname;
    // The workspace ships its own Tailwind stylesheet; public CSS would override its layers.
    const inWorkspace = /^\/workspace(?:\/|$)/.test(pathname ?? "");
    const publicPath =
      matches.length > 1 &&
      pathname &&
      /^\/(?:research|publications|news|blogs|members)?\/?$/.test(pathname)
        ? pathname.replace(/\/$/, "") || "/"
        : null;
    const canonical =
      loaderData && publicPath ? `${loaderData}${publicPath === "/" ? "/" : publicPath}` : null;
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "theme-color", content: "#0b0d0b" },
        ...(canonical ? [{ property: "og:url", content: canonical }] : []),
      ],
      links: [
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800;900&family=DM+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=Noto+Sans+TC:wght@400;500;600;700;800&display=swap",
        },
        ...(inWorkspace
          ? []
          : [
              { rel: "stylesheet", href: homeCss },
              { rel: "stylesheet", href: publicCss },
            ]),
        ...(canonical ? [{ rel: "canonical", href: canonical }] : []),
      ],
      scripts:
        canonical && publicPath === "/"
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
  return (
    <html lang="zh-Hant">
      <head>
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
