import { type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicMenu, publicSections } from "./public-menu";

/** The copyright line shared by every public footer. */
export const copyright = (affiliation: string) =>
  `© ${new Date().getFullYear()} HsuLab · ${affiliation}`;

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
        <div className="inner-footer__main">
          <a href={path("/")}>
            HSULAB<span>.</span>
          </a>
          <nav aria-label={t.site.footerNav}>
            {publicSections
              .filter(({ current }) => current !== "home")
              .map(({ href, current: page }) => (
                <a key={href} href={path(href)}>
                  {t.nav[page]}
                </a>
              ))}
          </nav>
        </div>
        <div className="inner-footer__legal">
          <small>{copyright(t.home.affiliation)}</small>
          <a href="#top">{t.site.backToTop}</a>
        </div>
      </footer>
    </div>
  );
}
