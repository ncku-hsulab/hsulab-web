import { useState } from "react";
import { seoLimits, type Organization, type SiteSeo } from "@/features/site/lib/site-seo";
import { useReportSeoEditing, useSeoSection } from "@/features/site/hooks/use-seo-section";
import { FieldSet, SectionActions, TermsField, TextField } from "./seo-form-parts";

type OrganizationDraft = { nameZh: string; nameEn: string; alternates: string[]; url: string };
const draftOf = (organization: Organization): OrganizationDraft => ({
  nameZh: organization.name.zh,
  nameEn: organization.name.en,
  alternates: organization.alternates,
  url: organization.url,
});

function OrganizationFields({
  value,
  onChange,
}: {
  value: OrganizationDraft;
  onChange: (value: OrganizationDraft) => void;
}) {
  const set = <K extends keyof OrganizationDraft>(key: K, next: OrganizationDraft[K]) =>
    onChange({ ...value, [key]: next });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField
        label="中文名稱"
        lang="zh-Hant"
        value={value.nameZh}
        onChange={(next) => set("nameZh", next)}
        limit={seoLimits.name}
      />
      <TextField
        label="English name"
        lang="en"
        value={value.nameEn}
        onChange={(next) => set("nameEn", next)}
        limit={seoLimits.name}
      />
      <div className="sm:col-span-2">
        <TermsField
          label="其他名稱"
          values={value.alternates}
          onChange={(next) => set("alternates", next)}
          max={seoLimits.alternates}
          limit={seoLimits.name}
        />
      </div>
      <div className="sm:col-span-2">
        <TextField
          label="網址"
          inputMode="url"
          value={value.url}
          onChange={(next) => set("url", next)}
          limit={300}
          placeholder="https://"
        />
      </div>
    </div>
  );
}

/** The university and college named in the homepage's structured data. */
export function SeoAffiliationSection({
  seo,
  overridden,
  reload,
}: {
  seo: SiteSeo;
  overridden: boolean;
  reload: () => Promise<void>;
}) {
  const saved = {
    university: draftOf(seo.affiliation.university),
    college: draftOf(seo.affiliation.college),
  };
  const [draft, setDraft] = useState(saved);
  const section = useSeoSection(reload);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useReportSeoEditing("affiliation", dirty || section.busy);

  return (
    <div className="grid gap-8">
      <FieldSet
        title="學院"
        info={
          <p>
            首頁結構化資料中的上層單位（parentOrganization）。中文頁以中文名稱為主，英文頁以英文名稱為主，另一語言與其他名稱列為別名。
          </p>
        }
      >
        <OrganizationFields
          value={draft.college}
          onChange={(college) => setDraft((previous) => ({ ...previous, college }))}
        />
      </FieldSet>
      <FieldSet title="大學" info={<p>學院所屬的大學。其他名稱放常用縮寫，例如 NCKU。</p>}>
        <OrganizationFields
          value={draft.university}
          onChange={(university) => setDraft((previous) => ({ ...previous, university }))}
        />
      </FieldSet>
      <SectionActions
        dirty={dirty}
        busy={section.busy}
        error={section.error}
        canReset={overridden}
        onRevert={() => {
          setDraft(saved);
          section.setError(null);
        }}
        onReset={() => void section.reset("affiliation", "所屬單位")}
        onSave={() => section.save({ group: "affiliation", ...draft })}
      />
    </div>
  );
}
