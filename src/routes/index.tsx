import { useEffect, useRef } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { renderHomeContent } from "../home-content";
import { getNews, getPublications } from "../public-content.functions";
import { PublicMenu } from "../public-menu";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [news, publications] = await Promise.all([getNews(), getPublications()]);
    return { news, publications };
  },
  head: () => ({
    meta: [
      { title: "HsuLab — 深度學習與跨域研究" },
      {
        name: "description",
        content:
          "HsuLab 研究實驗室，探索深度學習、電腦視覺、自然語言處理，以及健康與運動領域的跨域研究。",
      },
      { property: "og:title", content: "HsuLab — 深度學習與跨域研究" },
      { property: "og:description", content: "探索電腦視覺、自然語言處理與跨域研究。" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Home,
});

function Home() {
  const highlights = Route.useLoaderData();
  const home = useRef<HTMLDivElement>(null);
  useEffect(() => {
    document.documentElement.classList.add("js");
    let active = true;
    let cleanup: (() => void) | undefined;
    void import("../experience")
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
  }, [highlights]);

  return (
    <>
      <div ref={home} dangerouslySetInnerHTML={{ __html: renderHomeContent(highlights) }} />
      <PublicMenu current="home" />
    </>
  );
}
