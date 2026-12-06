import { DataState } from "@ncku-hsulab/ui/page-layout";
import { StatusText } from "@ncku-hsulab/ui/status-text";
import { CalendarPreferences } from "@/features/booking/components/calendar-preferences";
import { NotificationSettingsPanel } from "@/features/notifications/components/notification-settings";
import { PermissionSettings } from "@/features/notifications/components/permission-settings";
import { useNotificationSettings } from "@/features/notifications/hooks/use-notification-settings";
import { notificationStatus } from "@/features/notifications/lib/sync-status";

/**
 * The sections of 個人設定. Each renders and saves on its own, so the settings page and
 * the calendar's settings sheet show the same component (one source, not two copies).
 */
export const settingsSectionKeys = ["notifications", "permissions", "calendar"] as const;
export type SettingsSection = (typeof settingsSectionKeys)[number];

export const settingsSections: Record<SettingsSection, { label: string; description: string }> = {
  notifications: { label: "通知與裝置", description: "要通知什麼、勿擾時段與推播裝置。" },
  permissions: { label: "權限授予", description: "這台裝置的推播、安裝成 App 與行事曆訂閱連結。" },
  calendar: { label: "行事曆偏好", description: "時區、預設值與可被預約的時段。" },
};

export function SettingsSectionView({ section }: { section: SettingsSection }) {
  if (section === "calendar") return <CalendarPreferences />;
  return <NotificationSection section={section} />;
}

/** 通知與裝置 and 權限授予 read the same notification settings. */
function NotificationSection({ section }: { section: "notifications" | "permissions" }) {
  const notifications = useNotificationSettings();
  if (!notifications.settings && notifications.failed)
    return (
      <DataState
        status="error"
        message="暫時讀不到通知設定。"
        onRetry={() => void notifications.reload()}
      />
    );
  if (section === "permissions")
    // Shown while loading too: the device's own state does not wait for the server.
    return (
      <PermissionSettings
        settings={notifications.settings}
        thisDevice={notifications.thisDevice}
        reload={notifications.reload}
      />
    );
  if (!notifications.settings)
    return <DataState status="loading" rows={4} onRetry={() => void notifications.reload()} />;
  const status = notificationStatus(notifications.settings);
  return (
    <>
      {/* Only off-normal states speak (DESIGN.md §6): everything off. */}
      {status && !status.on && (
        <p aria-live="polite" className="mb-4 px-4">
          <StatusText label={status.text} tone="quiet" wrap />
        </p>
      )}
      <NotificationSettingsPanel
        settings={notifications.settings}
        thisDevice={notifications.thisDevice}
        onChange={notifications.setSettings}
        reload={notifications.reload}
      />
    </>
  );
}
