import { useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { EmptyState, PageHeader } from "@ncku-hsulab/ui/page-layout";
import { Segmented, segmentedPanelId } from "@ncku-hsulab/ui/segmented";
import { crumbsFor } from "@/features/workspace/lib/nav";
import { getSiteSeoSettingsFn } from "@/features/site/server/site-seo.functions";
import { SeoHomeSection } from "@/features/site/components/seo-home-section";
import { SeoKeywordsSection } from "@/features/site/components/seo-keywords-section";
import { SeoAffiliationSection } from "@/features/site/components/seo-affiliation-section";
import { SeoImageSection } from "@/features/site/components/seo-image-section";
import { displayHost } from "@/features/site/components/seo-previews";
import { useLoaderSeed } from "@/hooks/use-loader-seed";

type Settings = Awaited<ReturnType<typeof getSiteSeoSettingsFn>>;
type Ready = Extract<Settings, { ok: true }>;
type Tab = "home" | "image" | "keywords" | "affiliation";
const tabs: { value: Tab; label: string }[] = [
  { value: "home", label: "標題" },
  { value: "image", label: "分享圖" },
  { value: "keywords", label: "關鍵字" },
  { value: "affiliation", label: "單位" },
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
  // A slower read must not undo a newer save in a different tab.
  const apply = (next: Settings) =>
    setSettings((previous) =>
      previous.ok && next.ok && previous.version > next.version ? previous : next,
    );
  useLoaderSeed(initial, true, apply);
  const reload = async () => {
    const next = await getSiteSeoSettingsFn();
    if (!next.ok && next.error !== "FORBIDDEN") throw new Error("Settings unavailable");
    apply(next);
  };

  if (!settings.ok)
    return (
      <>
        <PageHeader title="搜尋與分享" breadcrumbs={crumbsFor("seo")} />
        <EmptyState
          title={settings.error === "FORBIDDEN" ? "需要網站管理員權限" : "暫時無法讀取設定"}
          info={
            settings.error === "FORBIDDEN"
              ? "請以網站管理員帳號登入後再設定。"
              : "請稍後重新整理頁面。"
          }
        />
      </>
    );

  const ready: Ready = settings;
  const host = displayHost(origin);
  const imageUrl = ready.seo.shareImage.path;
  return (
    <>
      <PageHeader
        title="搜尋與分享"
        info="首頁在搜尋結果與分享連結中的樣子：標題與描述、分享圖片、關鍵字與所屬單位。儲存後公開網站約一分鐘內更新。"
        breadcrumbs={crumbsFor("seo")}
      />
      <Segmented
        label="設定項目"
        kind="tabs"
        id="seo"
        stretch
        value={tab}
        options={tabs}
        onChange={setTab}
        className="mb-6"
      />
      {/* Keep each draft mounted across tab switches and settings refreshes. */}
      <div role="tabpanel" id={segmentedPanelId("seo", "home")} hidden={tab !== "home"}>
        <SeoHomeSection
          seo={ready.seo}
          overridden={ready.overridden.home}
          host={host}
          imageUrl={imageUrl}
          reload={reload}
        />
      </div>
      <div role="tabpanel" id={segmentedPanelId("seo", "image")} hidden={tab !== "image"}>
        <SeoImageSection
          imageUrl={imageUrl}
          custom={ready.seo.shareImage.custom}
          canUpload={ready.imageUpload}
          reload={reload}
        />
      </div>
      <div role="tabpanel" id={segmentedPanelId("seo", "keywords")} hidden={tab !== "keywords"}>
        <SeoKeywordsSection
          seo={ready.seo}
          overridden={ready.overridden.keywords}
          reload={reload}
        />
      </div>
      <div
        role="tabpanel"
        id={segmentedPanelId("seo", "affiliation")}
        hidden={tab !== "affiliation"}
      >
        <SeoAffiliationSection
          seo={ready.seo}
          overridden={ready.overridden.affiliation}
          reload={reload}
        />
      </div>
    </>
  );
}
