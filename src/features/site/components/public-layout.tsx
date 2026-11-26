import { type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicMenu } from "./public-menu";
import type { PublicSection } from "./public-menu-links";
import { FooterBar } from "./footer-bar";
import { PublicToaster } from "./public-toaster";
import { BrandLink } from "@/features/brand/components/brand-link";
import { Logo } from "@/features/brand/components/logo";

export function PublicLayout({
  children,
  current,
}: Readonly<{ children: ReactNode; current?: PublicSection }>) {
  const { locale, t, path } = useI18n();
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
      <FooterBar locale={locale} />
      <PublicToaster />
    </div>
  );
}
