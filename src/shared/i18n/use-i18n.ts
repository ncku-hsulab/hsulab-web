import { useParams } from "@tanstack/react-router";
import { defaultLocale, isLocale, localePath, type SiteLocale } from "./locales";
import { format, messages } from "./messages";

/** Language of the current public page, from the `/$lang` route segment. */
export function useLocale(): SiteLocale {
  const params = useParams({ strict: false }) as { lang?: string };
  return isLocale(params.lang) ? params.lang : defaultLocale;
}

export function useI18n() {
  const locale = useLocale();
  return {
    locale,
    t: messages[locale],
    format,
    /** Site path in the current language: `path("/blogs")` → `/en/blogs`. */
    path: (href: string) => localePath(locale, href),
  };
}
