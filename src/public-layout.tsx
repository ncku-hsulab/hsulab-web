import { type ReactNode } from "react";
import { useI18n } from "./i18n/use-i18n";
import { PublicMenu, publicSections } from "./public-menu";

export function PublicLayout({
  children,
  current,
}: Readonly<{ children: ReactNode; current?: (typeof publicSections)[number]["current"] }>) {
  const { t, path } = useI18n();
  return (
    <div className="inner-page">
      <a className="skip-link" href="#main-content">
        {t.site.skip}
      </a>
      <header className="inner-header">
        <a className="inner-brand" href={path("/")} aria-label={t.site.homeLabel}>
          HSULAB<span>.</span>
        </a>
        <PublicMenu current={current} />
      </header>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="inner-footer">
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
      </footer>
    </div>
  );
}
