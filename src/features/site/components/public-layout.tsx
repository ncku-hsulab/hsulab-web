import { type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicMenu, publicSections } from "./public-menu";
import { FooterBar } from "./footer-bar";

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
        <a className="inner-brand" href={path("/")} aria-label={t.site.homeLabel}>
          <span className="inner-brand__mark" aria-hidden="true">
            H
          </span>
          <span className="inner-brand__name">HSULAB</span>
        </a>
        <PublicMenu current={current} />
      </header>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="inner-footer">
        <FooterBar
          brand={
            <a className="footer-bar__brand" href={path("/")}>
              HSULAB<span>.</span>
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
          backToTop={t.site.backToTop}
        />
      </footer>
    </div>
  );
}
