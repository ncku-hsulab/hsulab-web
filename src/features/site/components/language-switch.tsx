import { useRouterState } from "@tanstack/react-router";
import { localeCookie, localeLabel, siteLocales, switchLocalePath } from "@/lib/i18n/locales";
import { useI18n } from "@/lib/i18n/use-i18n";
import { track } from "@/features/analytics/lib/events";

/** 中 / EN toggle; links to the same page in the other language and remembers the choice. */
export function LanguageSwitch() {
  const { locale, t } = useI18n();
  const location = useRouterState({ select: (state) => state.location });
  return (
    <nav className="language-switch" aria-label={t.site.language}>
      {siteLocales.map((entry) => (
        <a
          key={entry}
          href={switchLocalePath(location.pathname, entry) + (location.searchStr ?? "")}
          hrefLang={entry === "zh" ? "zh-Hant" : "en"}
          lang={entry === "zh" ? "zh-Hant" : "en"}
          aria-current={entry === locale ? "true" : undefined}
          aria-label={localeLabel[entry].name}
          onClick={() => {
            if (entry !== locale) track("language", { to: entry });
            document.cookie = `${localeCookie}=${entry}; Path=/; Max-Age=31536000; SameSite=Lax`;
          }}
        >
          {localeLabel[entry].short}
        </a>
      ))}
    </nav>
  );
}
