import { useEffect, useLayoutEffect, useRef } from "react";
import { PublicMenu } from "@/features/site/components/public-menu";
import { useLocale } from "@/lib/i18n/use-i18n";
import { HomeContent, type HomeData } from "@/features/home/components/home-content";
import { endHomeIntro, holdHeroTitle, homeInteractive } from "@/features/home/lib/intro-lifecycle";

/**
 * The homepage. Motion, the 3D figure and the accordion are loaded after hydration and
 * attached to the markup; they clean up when the page is left or the language changes.
 */
export function HomePage({ data }: { data: HomeData }) {
  const locale = useLocale();
  const home = useRef<HTMLDivElement>(null);
  // Before paint on in-site navigation (a full load's head script already did this): the
  // title stays hidden until the motion spells it out, so HSULAB. never flashes first.
  useLayoutEffect(() => {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) holdHeroTitle(true);
    return () => holdHeroTitle(false);
  }, [data, locale]);
  useEffect(() => {
    const element = home.current;
    document.documentElement.classList.add("js");
    let active = true;
    let cleanup: (() => void) | undefined;
    const events = new AbortController();
    home.current?.querySelector(".loader__skip")?.addEventListener("click", endHomeIntro, {
      signal: events.signal,
    });
    void import("@/features/home/lib/home-motion")
      .then(({ mountHomeExperience }) => {
        if (active && home.current) {
          cleanup = mountHomeExperience(home.current);
          homeInteractive();
        }
      })
      .catch(() => {
        if (!active) return;
        const loader = home.current?.querySelector<HTMLElement>("#loader");
        if (loader) loader.hidden = true;
        holdHeroTitle(false);
        homeInteractive();
        endHomeIntro();
      });
    return () => {
      active = false;
      events.abort();
      cleanup?.();
      // React's development effect replay keeps the element mounted. It must not
      // dismiss the first-load screen while the interaction module is still pending.
      if (!element?.isConnected) {
        homeInteractive();
        endHomeIntro();
      }
    };
  }, [data, locale]);

  return (
    <>
      {/* Keyed so a language switch remounts the markup the home motion has modified. */}
      <div ref={home} key={locale}>
        <HomeContent data={data} locale={locale} />
      </div>
      <PublicMenu current="home" />
    </>
  );
}
