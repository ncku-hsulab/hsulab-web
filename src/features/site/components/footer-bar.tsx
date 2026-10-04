import { localePath, type SiteLocale } from "@/lib/i18n/locales";
import { messages } from "@/lib/i18n/messages";
import { Logo } from "@/features/brand/components/logo";
import { copyright } from "@/features/site/lib/copyright";

/** One public footer for the homepage and every public content page. */
export function FooterBar({ locale }: { locale: SiteLocale }) {
  const t = messages[locale];
  const path = (href: string) => localePath(locale, href);
  const pages = ["research", "publications", "news", "blogs", "members"] as const;
  return (
    <footer className="site-footer inner-footer">
      <div className="footer-bar__main">
        <a
          className="footer-bar__brand site-footer__brand"
          href={path("/")}
          aria-label={t.site.homeLabel}
        >
          <Logo tone="lime" wordmark className="footer-bar__logo" />
        </a>
        <nav aria-label={t.site.footerNav} className="footer-bar__nav">
          {pages.map((page) => (
            <a key={page} href={path(`/${page}`)}>
              {t.nav[page]}
            </a>
          ))}
        </nav>
      </div>
      <div className="footer-bar__legal">
        <small>{copyright(t.home.affiliation)}</small>
        <span className="footer-bar__legal-links">
          <a href="mailto:contact@hsulab.net">{t.site.contactUs} · contact@hsulab.net</a>
          <a href={path("/brand")}>{t.site.brandAssets}</a>
          <a href="#top">{t.site.backToTop}</a>
        </span>
      </div>
    </footer>
  );
}
