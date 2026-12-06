import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { requireWorkspaceAccess } from "@/features/auth/lib/workspace-access";
import { SettingsPage } from "@/features/settings/pages/settings-page";
import {
  settingsSectionKeys as sections,
  type SettingsSection,
} from "@/features/settings/components/settings-sections";

const layout = getRouteApi("/workspace");

export const Route = createFileRoute("/workspace/settings")({
  beforeLoad: () => requireWorkspaceAccess("/workspace/settings", "member"),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "個人設定 — HsuLab 網站管理" }] }),
  staticData: { pageWidth: "narrow" },
  validateSearch: (search: Record<string, unknown>): { section?: SettingsSection } =>
    sections.includes(search.section as SettingsSection)
      ? { section: search.section as SettingsSection }
      : {},
  component: Settings,
});

function Settings() {
  const { identity, summary } = layout.useLoaderData();
  const member = identity?.state === "authenticated" ? identity.member : null;
  return (
    <SettingsPage
      section={Route.useSearch().section}
      account={
        member && summary
          ? { id: member.id, displayName: member.displayName ?? "", level: summary.level }
          : null
      }
    />
  );
}
