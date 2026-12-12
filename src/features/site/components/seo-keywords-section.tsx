import { useState } from "react";
import type { SiteLocale } from "@/lib/i18n/locales";
import { keywordChanges, seoLimits, type SiteSeo } from "@/features/site/lib/site-seo";
import { useSeoDraft } from "@/features/site/hooks/use-seo-section";
import { LocaleTabs, SectionActions, TermsField } from "./seo-form-parts";

/** The homepage keywords tag, one list per language. */
export function SeoKeywordsSection({
  seo,
  overridden,
  reload,
}: {
  seo: SiteSeo;
  overridden: boolean;
  reload: () => Promise<void>;
}) {
  const [locale, setLocale] = useState<SiteLocale>("zh");
  const saved = { zh: seo.home.zh.keywords, en: seo.home.en.keywords };
  const { section, draft, dirty, update, revert } = useSeoDraft(saved, reload);

  return (
    <div className="grid gap-6">
      <LocaleTabs value={locale} onChange={setLocale} />
      <TermsField
        key={locale}
        label={locale === "zh" ? "中文頁關鍵字" : "English keywords"}
        values={draft[locale]}
        onChange={(values) => update(locale, values)}
        max={seoLimits.keywords}
        limit={seoLimits.keyword}
        info={
          <>
            <p>
              只放在首頁的 keywords 標記。Google
              不看這個標記，排名主要取決於標題、描述與頁面內容；Bing 等其他搜尋引擎可能參考。
            </p>
            <p className="mt-1.5">預設包含 HsuLab、HSU Lab、英文全名、NCKU 與所屬單位名稱。</p>
          </>
        }
      />
      <SectionActions
        dirty={dirty}
        busy={section.busy}
        error={section.error}
        canReset={overridden}
        onRevert={revert}
        onReset={() => void section.reset("keywords", "關鍵字")}
        onSave={() => section.save(keywordChanges(saved, draft))}
      />
    </div>
  );
}
