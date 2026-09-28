import { useI18n } from "@/lib/i18n/use-i18n";
import { localeLabel, type SiteLocale } from "@/lib/i18n/locales";
import { htmlLang } from "@/features/content/lib/post-view";

export function LanguageBadge({ locale }: { locale: SiteLocale }) {
  const { locale: current } = useI18n();
  if (locale === current) return null;
  return (
    <span className="post-lang" lang={htmlLang(locale)}>
      {localeLabel[locale].name}
    </span>
  );
}
