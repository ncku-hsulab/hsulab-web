import { useEffect, useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { renderHomeContent } from "../../home-content";
import { getNews } from "../../public-posts.functions";
import { getPublications } from "../../public-publications.functions";
import { PublicMenu } from "../../public-menu";
import { isLocale } from "../../i18n/locales";
import { messages } from "../../i18n/messages";
import { useLocale } from "../../i18n/use-i18n";

export const Route = createFileRoute("/$lang/")({
  loader: async ({ params }) => {
    const locale = isLocale(params.lang) ? params.lang : "zh";
    const [news, publications] = await Promise.all([
      getNews({ data: { locale } }),
      getPublications({ data: { locale } }),
    ]);
    return { news, publications };
  },
  head: ({ params }) => {
    const t = messages[isLocale(params.lang) ? params.lang : "zh"].meta;
    return {
      meta: [
        { title: t.homeTitle },
        { name: "description", content: t.homeDescription },
        { property: "og:title", content: t.homeTitle },
        { property: "og:description", content: t.homeShort },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: Home,
});

function Home() {
  const highlights = Route.useLoaderData();
  const locale = useLocale();
  const home = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.documentElement.classList.add("js");
    let active = true;
    let cleanup: (() => void) | undefined;
    void import("../../experience")
      .then(({ mountHomeExperience }) => {
        if (active && home.current) cleanup = mountHomeExperience(home.current);
      })
      .catch(() => {
        if (!active) return;
        const loader = home.current?.querySelector<HTMLElement>("#loader");
        if (loader) loader.hidden = true;
        document.documentElement.classList.remove("loading");
      });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [highlights, locale]);

  return (
    <>
      <div ref={home} dangerouslySetInnerHTML={{ __html: renderHomeContent(highlights, locale) }} />
      <PublicMenu current="home" />
    </>
  );
}
