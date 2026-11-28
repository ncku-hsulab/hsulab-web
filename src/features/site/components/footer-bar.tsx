import { ArrowUp } from "lucide-react";
import { localePath, type SiteLocale } from "@/lib/i18n/locales";
import { messages } from "@/lib/i18n/messages";
import { Logo } from "@/features/brand/components/logo";
import { copyright } from "@/features/site/lib/copyright";
import { CookieSettingsButton } from "@/features/analytics/components/cookie-settings-button";

/**
 * One public footer for the homepage and every public content page: the brand, the site's
 * sections and how to reach the lab in three clear columns, then a quiet bottom row.
 */
export function FooterBar({ locale }: { locale: SiteLocale }) {
  const t = messages[locale];
  const path = (href: string) => localePath(locale, href);
  const pages = ["research", "publications", "news", "blogs", "members"] as const;
  return (
    <footer className="site-footer inner-footer">
      <div className="footer-bar__main">
        <div className="footer-bar__brand-block">
          <a
            className="footer-bar__brand site-footer__brand"
            href={path("/")}
            aria-label={t.site.homeLabel}
          >
            <Logo tone="lime" wordmark className="footer-bar__logo" />
          </a>
          <p className="footer-bar__tagline">{t.home.affiliation}</p>
        </div>
        <nav aria-label={t.site.footerNav} className="footer-bar__column">
          <h2 className="footer-bar__label">{t.site.footerSite}</h2>
          <ul className="footer-bar__nav">
            {pages.map((page) => (
              <li key={page}>
                <a href={path(`/${page}`)}>{t.nav[page]}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="footer-bar__column">
          <h2 className="footer-bar__label">{t.site.footerContact}</h2>
          <a className="footer-bar__email" href="mailto:contact@hsulab.net">
            contact@hsulab.net
          </a>
          <a className="footer-bar__minor" href={path("/brand")}>
            {t.site.brandAssets}
          </a>
        </div>
      </div>
      <div className="footer-bar__legal">
        <small>{copyright(t.home.affiliation)}</small>
        <CookieSettingsButton
          label={t.cookies.settings}
          className="cookie-settings-link footer-bar__minor"
        />
        <a className="footer-bar__top" href="#top">
          <span>{t.site.backToTop.replace(" ↑", "")}</span>
          <ArrowUp aria-hidden />
        </a>
      </div>
    </footer>
  );
}
