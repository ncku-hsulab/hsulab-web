import { useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { EmptyState, Page, PageHeader } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { getSiteSeoSettingsFn } from "@/features/site/server/site-seo.functions";
import { SeoHomeSection } from "@/features/site/components/seo-home-section";
import { SeoKeywordsSection } from "@/features/site/components/seo-keywords-section";
import { SeoAffiliationSection } from "@/features/site/components/seo-affiliation-section";
import { SeoImageSection } from "@/features/site/components/seo-image-section";
import { displayHost } from "@/features/site/components/seo-previews";

type Settings = Awaited<ReturnType<typeof getSiteSeoSettingsFn>>;
type Ready = Extract<Settings, { ok: true }>;
type Tab = "home" | "image" | "keywords" | "affiliation";
const tabs: { value: Tab; label: string }[] = [
  { value: "home", label: "標題與描述" },
  { value: "image", label: "分享圖片" },
  { value: "keywords", label: "關鍵字" },
  { value: "affiliation", label: "所屬單位" },
];

const root = getRouteApi("__root__");

/**
 * 系統 › 搜尋與分享 (website admins): the homepage's search-result text, the share preview
 * image, keywords and the affiliation in structured data. One part at a time.
 */
export function SeoSettingsPage({ initial }: { initial: Settings }) {
  const origin = root.useLoaderData()?.origin ?? null;
  const [settings, setSettings] = useState(initial);
  const [tab, setTab] = useState<Tab>("home");
  const reload = async () => {
    const next = await getSiteSeoSettingsFn().catch(() => null);
    if (next) setSettings(next);
  };

  if (!settings.ok)
    return (
      <Page width="narrow">
        <EmptyState
          title={settings.error === "FORBIDDEN" ? "需要網站管理員權限" : "暫時無法讀取設定"}
          description={
            settings.error === "FORBIDDEN"
              ? "請以網站管理員帳號登入後再設定。"
              : "請稍後重新整理頁面。"
          }
        />
      </Page>
    );

  const ready: Ready = settings;
  const host = displayHost(origin);
  const imageUrl = ready.seo.shareImage.path;
  return (
    <Page width="narrow">
      <PageHeader
        title="搜尋與分享"
        description="首頁在搜尋結果與分享連結中的樣子。儲存後公開網站約一分鐘內更新。"
      />
      <Segmented label="設定項目" value={tab} options={tabs} onChange={setTab} className="mb-6" />
      {/* Every part stays mounted so switching keeps unsaved edits; each restarts (its key)
          only when what is saved for it changes. */}
      <div hidden={tab !== "home"}>
        <SeoHomeSection
          key={JSON.stringify([ready.seo.home, ready.overridden.home])}
          seo={ready.seo}
          overridden={ready.overridden.home}
          host={host}
          imageUrl={imageUrl}
          reload={reload}
        />
      </div>
      <div hidden={tab !== "image"}>
        <SeoImageSection
          imageUrl={imageUrl}
          custom={ready.seo.shareImage.custom}
          canUpload={ready.imageUpload}
          reload={reload}
        />
      </div>
      <div hidden={tab !== "keywords"}>
        <SeoKeywordsSection
          key={JSON.stringify([ready.seo.home.zh.keywords, ready.seo.home.en.keywords])}
          seo={ready.seo}
          overridden={ready.overridden.keywords}
          reload={reload}
        />
      </div>
      <div hidden={tab !== "affiliation"}>
        <SeoAffiliationSection
          key={JSON.stringify([ready.seo.affiliation, ready.overridden.affiliation])}
          seo={ready.seo}
          overridden={ready.overridden.affiliation}
          reload={reload}
        />
      </div>
    </Page>
  );
}
