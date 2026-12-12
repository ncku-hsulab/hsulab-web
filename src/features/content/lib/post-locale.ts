import { Locale } from "@/generated/prisma/enums.js";
import type { SiteLocale } from "@/lib/i18n/locales";

/** Picks one row per slug: the requested language when it exists, otherwise the original. */
export function preferLocale<T extends { slug: string; locale: Locale }>(
  rows: T[],
  locale: SiteLocale,
) {
  const wanted = locale === "en" ? Locale.EN : Locale.ZH;
  const bySlug = new Map<string, T>();
  for (const row of rows) {
    const current = bySlug.get(row.slug);
    if (!current || (current.locale !== wanted && row.locale === wanted)) bySlug.set(row.slug, row);
  }
  return [...bySlug.values()];
}
