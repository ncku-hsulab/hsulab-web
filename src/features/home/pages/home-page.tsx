import { useEffect, useRef } from "react";
import { useRouter } from "@tanstack/react-router";
import { PublicMenu } from "@/features/site/components/public-menu";
import { useLocale } from "@/lib/i18n/use-i18n";
import { HomeContent, type HomeData } from "@/features/home/components/home-content";
import { endHomeIntro, holdHeroTitle, homeInteractive } from "@/features/home/lib/intro-lifecycle";
import { bindHomeSections } from "@/features/home/lib/home-sections";

/** The rendered page and native disclosures work before the optional motion module arrives. */
export function HomePage({ data }: { data: HomeData }) {
  const locale = useLocale();
  const router = useRouter();
  const home = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = home.current;
    if (!root) return;
    return bindHomeSections(root, (options) => void router.navigate(options));
  }, [router, locale]);
  useEffect(() => {
    const root = home.current;
    if (!root) return;
    let active = true;
    let cleanup: (() => void) | undefined;
    void import("@/features/home/lib/home-motion")
      .then(({ mountHomeExperience }) => {
        if (active) {
          cleanup = mountHomeExperience(root);
          homeInteractive();
        }
      })
      .catch(() => {
        if (active) {
          homeInteractive();
          holdHeroTitle(false);
          endHomeIntro();
        }
      });
    return () => {
      active = false;
      cleanup?.();
      if (!root.isConnected) {
        homeInteractive();
        holdHeroTitle(false);
        endHomeIntro();
      }
    };
  }, [data, locale]);

  return (
    <>
      <div ref={home} key={locale}>
        <HomeContent data={data} locale={locale} />
      </div>
      <PublicMenu current="home" />
    </>
  );
}
