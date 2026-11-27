import { useNavigate } from "@tanstack/react-router";
import { Page, PageHeader } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import {
  settingsSectionKeys,
  settingsSections,
  SettingsSectionView,
  type SettingsSection,
} from "@/features/settings/components/settings-sections";

export type { SettingsSection };

/** 個人設定: one section at a time, chosen with the pill switch (and kept in the URL). */
export function SettingsPage({ section }: { section: SettingsSection }) {
  const navigate = useNavigate({ from: "/workspace/settings" });
  return (
    <Page width="narrow">
      <PageHeader title="個人設定" description={settingsSections[section].description} />
      <Segmented
        label="設定分類"
        className="mb-6"
        value={section}
        options={settingsSectionKeys.map((key) => ({
          value: key,
          label: settingsSections[key].label,
        }))}
        onChange={(value) =>
          void navigate({ search: { section: value }, replace: true, resetScroll: false })
        }
      />
      <SettingsSectionView section={section} />
    </Page>
  );
}
