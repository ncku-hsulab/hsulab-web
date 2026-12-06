import { Bell, CalendarCog, Smartphone } from "lucide-react";
import { useMediaQuery } from "@ncku-hsulab/ui/hooks/use-media-query";
import { PageHeader } from "@ncku-hsulab/ui/page-layout";
import { SPLIT_QUERY } from "@ncku-hsulab/ui/navigation/breakpoints";
import { SectionLayout, type SectionPage } from "@ncku-hsulab/ui/section-layout";
import { TabIntro } from "@ncku-hsulab/ui/tab-intro";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import {
  AccountProfile,
  AccountLinks,
  SignOutSection,
} from "@/features/settings/components/account-section";
import {
  settingsSectionKeys,
  settingsSections,
  SettingsSectionView,
  type SettingsSection,
} from "@/features/settings/components/settings-sections";

export type { SettingsSection };

const icons = { notifications: Bell, permissions: Smartphone, calendar: CalendarCog } as const;
const href = (section: SettingsSection) => `/workspace/settings?section=${section}`;
const pages: SectionPage<SettingsSection>[] = settingsSectionKeys.map((key) => ({
  value: key,
  label: settingsSections[key].label,
  href: href(key),
  icon: icons[key],
}));
const crumbs = [{ label: "個人設定", href: "/workspace/settings" }];

export type SettingsAccount = { id?: string; displayName: string; level: WebsiteLevel };

/**
 * 個人設定 (UI-PATTERNS §4): tabs from 768 px; on phones, iOS Settings: the account at the top,
 * a row per section (each `?section=`), then the account's links and 登出 at the bottom; phones
 * have no avatar menu, so this page carries it.
 */
export function SettingsPage({
  section,
  account,
}: {
  section: SettingsSection | undefined;
  account: SettingsAccount | null;
}) {
  const wide = useMediaQuery(SPLIT_QUERY);
  // The phone's list sits at the bare URL; wider screens open the first section there.
  const atList = !wide && !section;
  const value = section ?? (wide ? "notifications" : ("account" as SettingsSection));
  return (
    <SectionLayout
      label="設定分類"
      title="個人設定"
      crumbs={crumbs}
      header={
        <>
          <PageHeader title="個人設定" phoneTitle="large" />
          {atList && account && <AccountProfile account={account} />}
        </>
      }
      pages={pages}
      value={value}
      root={"account" as SettingsSection}
      phoneRoot="list+content"
    >
      {atList ? (
        <>
          <AccountLinks />
          <SignOutSection />
        </>
      ) : (
        <>
          <TabIntro info={settingsSections[value].description} />
          <SettingsSectionView section={value} />
        </>
      )}
    </SectionLayout>
  );
}
