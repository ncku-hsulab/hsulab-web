import { useState } from "react";
import type { SiteLocale } from "@/lib/i18n/locales";
import { recommendedLength, seoLimits, type SiteSeo } from "@/features/site/lib/site-seo";
import { useReportSeoEditing, useSeoSection } from "@/features/site/hooks/use-seo-section";
import { CountedField, LocaleTabs, SectionActions } from "./seo-form-parts";
import { SearchPreview, ShareCardPreview } from "./seo-previews";

type Draft = Record<SiteLocale, { title: string; description: string }>;
const draftOf = (seo: SiteSeo): Draft => ({
  zh: { title: seo.home.zh.title, description: seo.home.zh.description },
  en: { title: seo.home.en.title, description: seo.home.en.description },
});

/** Homepage title and description in both languages, with search and share previews. */
export function SeoHomeSection({
  seo,
  overridden,
  host,
  imageUrl,
  reload,
}: {
  seo: SiteSeo;
  overridden: boolean;
  host: string;
  imageUrl: string;
  reload: () => Promise<void>;
}) {
  const [locale, setLocale] = useState<SiteLocale>("zh");
  const [draft, setDraft] = useState(() => draftOf(seo));
  const section = useSeoSection(reload);
  const saved = draftOf(seo);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useReportSeoEditing("home", dirty || section.busy);
  const current = draft[locale];
  const set = (field: "title" | "description", value: string) =>
    setDraft((previous) => ({ ...previous, [locale]: { ...previous[locale], [field]: value } }));

  return (
    <div className="grid gap-6">
      <LocaleTabs value={locale} onChange={setLocale} />
      <div className="grid gap-4">
        <CountedField
          label="首頁標題"
          lang={locale === "en" ? "en" : "zh-Hant"}
          value={current.title}
          onChange={(value) => set("title", value)}
          recommended={recommendedLength.title[locale]}
          limit={seoLimits.title}
          info={
            <p>
              顯示在搜尋結果與分享卡片的標題。超過建議長度時，Google 通常會以「…」截斷。
              {locale === "zh"
                ? "中文約 32 字以內較完整。"
                : "English titles show in full up to about 60 characters."}
              其他頁面的標題維持「頁名 — HsuLab」，不在這裡設定。
            </p>
          }
        />
        <CountedField
          label="首頁描述"
          multiline
          lang={locale === "en" ? "en" : "zh-Hant"}
          value={current.description}
          onChange={(value) => set("description", value)}
          recommended={recommendedLength.description[locale]}
          limit={seoLimits.description}
          info={
            <p>
              搜尋結果標題下方的說明，也是分享卡片的描述。Google 有時會改用頁面內容；
              {locale === "zh" ? "中文約 80 字" : "about 160 characters in English"}
              以內最不容易被截斷。實驗室全名只用英文 Health, Sports, and Uplift Lab。
            </p>
          }
        />
      </div>
      <div className="grid gap-6">
        <SearchPreview
          host={host}
          locale={locale}
          title={current.title}
          description={current.description}
        />
        <ShareCardPreview
          host={host}
          imageUrl={imageUrl}
          title={current.title}
          description={current.description}
        />
      </div>
      <SectionActions
        dirty={dirty}
        busy={section.busy}
        error={section.error}
        canReset={overridden}
        onRevert={() => {
          setDraft(saved);
          section.setError(null);
        }}
        onReset={() => void section.reset("home", "首頁標題與描述")}
        onSave={() =>
          section.save({
            group: "home",
            titleZh: draft.zh.title,
            titleEn: draft.en.title,
            descriptionZh: draft.zh.description,
            descriptionEn: draft.en.description,
          })
        }
      />
    </div>
  );
}
