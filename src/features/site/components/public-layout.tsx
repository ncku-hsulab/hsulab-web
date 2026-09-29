import { type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicMenu, publicSections } from "./public-menu";
import { FooterBar } from "./footer-bar";
import { BrandLink } from "@/features/brand/components/brand-link";
import { Logo } from "@/features/brand/components/logo";

export function PublicLayout({
  children,
  current,
}: Readonly<{ children: ReactNode; current?: (typeof publicSections)[number]["current"] }>) {
  const { t, path } = useI18n();
  return (
    <div className="inner-page" id="top">
      <a className="skip-link" href="#main-content">
        {t.site.skip}
      </a>
      <header className="inner-header">
        <BrandLink
          className="inner-brand"
          href={path("/")}
          holdHref={path("/brand")}
          label={t.site.homeLabel}
          title={t.site.holdHint}
        >
          <Logo wordmark />
        </BrandLink>
        <PublicMenu current={current} />
      </header>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="inner-footer">
        <FooterBar
          brand={
            <a className="footer-bar__brand" href={path("/")}>
              <Logo tone="lime" wordmark className="footer-bar__logo" />
            </a>
          }
          links={publicSections
            .filter(({ current }) => current !== "home")
            .map(({ href, current: page }) => (
              <a key={href} href={path(href)}>
                {t.nav[page]}
              </a>
            ))}
          navLabel={t.site.footerNav}
          affiliation={t.home.affiliation}
          assets={{ href: path("/brand"), label: t.site.brandAssets }}
          backToTop={t.site.backToTop}
        />
      </footer>
    </div>
  );
}
