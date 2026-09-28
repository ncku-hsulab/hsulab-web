import { htmlLang, siteLocales, switchLocalePath, type SiteLocale } from "./locales";

/**
 * The language-neutral address of a page (`/en/blogs/x` → `/blogs/x`). It redirects each
 * visitor to their preferred language, which is what `x-default` is for.
 */
export function neutralPath(localizedPath: string): string {
  return localizedPath.replace(/^\/(?:zh|en)(?=\/|$)/, "") || "/";
}

/** `hreflang` targets for a page that exists in `locales`; x-default only when there is a choice. */
export function languageAlternates(
  localizedPath: string,
  locales: readonly SiteLocale[] = siteLocales,
): { hrefLang: string; path: string }[] {
  if (locales.length < 2) return [];
  return [
    ...locales.map((locale) => ({
      hrefLang: htmlLang[locale],
      path: switchLocalePath(localizedPath, locale),
    })),
    { hrefLang: "x-default", path: neutralPath(localizedPath) },
  ];
}

/** Headers for a redirect that depends on the visitor's language. */
export const negotiatedRedirectHeaders = {
  Vary: "Accept-Language, Cookie",
  "Cache-Control": "private, no-cache",
};
