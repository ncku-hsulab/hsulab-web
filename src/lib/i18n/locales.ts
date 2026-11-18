export const siteLocales = ["zh", "en"] as const;
export type SiteLocale = (typeof siteLocales)[number];
export const defaultLocale: SiteLocale = "zh";
export const localeCookie = "hsulab-lang";

/** `lang` attribute and Open Graph locale for each site language. */
export const htmlLang: Record<SiteLocale, string> = { zh: "zh-Hant", en: "en" };
export const ogLocale: Record<SiteLocale, string> = { zh: "zh_TW", en: "en_US" };
export const localeLabel: Record<SiteLocale, { short: string; name: string }> = {
  zh: { short: "中", name: "中文" },
  en: { short: "EN", name: "English" },
};

export function isLocale(value: unknown): value is SiteLocale {
  return value === "zh" || value === "en";
}

/** Sections reachable without a language prefix (x-default); they redirect to the visitor's language. */
export const neutralSections = [
  "research",
  "publications",
  "news",
  "blogs",
  "members",
  "pages",
  "search",
] as const;

/** Prefixes a site path (`/blogs/x`) with the language (`/en/blogs/x`). */
export function localePath(locale: SiteLocale, path = "/"): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return clean === "/" ? `/${locale}` : `/${locale}${clean}`;
}

/** The same page in another language: swaps the leading `/zh` or `/en`. */
export function switchLocalePath(pathname: string, locale: SiteLocale): string {
  const rest = pathname.replace(/^\/(?:zh|en)(?=\/|$)/, "");
  return localePath(locale, rest || "/");
}

/** Picks a language from a cookie value, then the Accept-Language header. */
export function negotiateLocale(cookie: string | undefined, acceptLanguage: string | null) {
  if (isLocale(cookie)) return cookie;
  const preferred = (acceptLanguage ?? "")
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag: tag?.toLowerCase() ?? "", q: q ? Number(q) : 1 };
    })
    .filter((entry) => entry.tag && Number.isFinite(entry.q))
    .sort((a, b) => b.q - a.q);
  for (const { tag } of preferred) {
    if (tag.startsWith("zh")) return "zh";
    if (tag.startsWith("en")) return "en";
  }
  return defaultLocale;
}
