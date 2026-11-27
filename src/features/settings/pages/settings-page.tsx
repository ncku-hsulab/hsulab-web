import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Page, PageHeader } from "@/features/workspace/components/page-layout";
import { Segmented } from "@/features/workspace/components/segmented";
import { CalendarPreferences } from "@/features/booking/components/calendar-preferences";
import { NotificationSettingsPanel } from "@/features/notifications/components/notification-settings";
import { PermissionSettings } from "@/features/notifications/components/permission-settings";
import { useNotificationSettings } from "@/features/notifications/hooks/use-notification-settings";
import { notificationStatus } from "@/features/notifications/lib/sync-status";

export type SettingsSection = "notifications" | "permissions" | "calendar";

const sections: { value: SettingsSection; label: string; description: string }[] = [
  { value: "notifications", label: "通知與裝置", description: "要通知什麼、勿擾時段與推播裝置。" },
  {
    value: "permissions",
    label: "權限授予",
    description: "推播權限、安裝成 App 與行事曆訂閱連結。",
  },
  {
    value: "calendar",
    label: "行事曆偏好",
    description: "時區、一週起始日、預設值與可被預約的時段。",
  },
];

/** 個人設定: one section at a time, chosen with the pill switch (and kept in the URL). */
export function SettingsPage({ section }: { section: SettingsSection }) {
  const navigate = useNavigate({ from: "/workspace/settings" });
  const notifications = useNotificationSettings();
  const current = sections.find((item) => item.value === section)!;
  const status = notificationStatus(notifications.settings);
  return (
    <Page width="narrow">
      <PageHeader title="個人設定" description={current.description} />
      <Segmented
        label="設定分類"
        className="mb-6"
        value={section}
        options={sections.map((item) => ({ value: item.value, label: item.label }))}
        onChange={(value) =>
          void navigate({ search: { section: value }, replace: true, resetScroll: false })
        }
      />
      {section === "calendar" ? (
        <CalendarPreferences />
      ) : !notifications.settings ? (
        notifications.failed ? (
          <div className="grid place-items-center gap-3 py-12 text-center">
            <p className="text-[13px] text-muted-foreground">暫時讀不到通知設定。</p>
            <Button size="sm" variant="outline" onClick={() => void notifications.reload()}>
              重試
            </Button>
          </div>
        ) : (
          <div className="grid gap-3" aria-busy="true" aria-label="讀取中">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-28 animate-pulse rounded-2xl bg-muted/60" />
            ))}
          </div>
        )
      ) : section === "notifications" ? (
        <>
          {status && (
            <p
              aria-live="polite"
              className={
                status.on
                  ? "mb-4 px-1 text-[13px] text-success"
                  : "mb-4 px-1 text-[13px] text-muted-foreground"
              }
            >
              {status.text}
            </p>
          )}
          <NotificationSettingsPanel
            settings={notifications.settings}
            thisDevice={notifications.thisDevice}
            onChange={notifications.setSettings}
            reload={notifications.reload}
          />
        </>
      ) : (
        <PermissionSettings
          settings={notifications.settings}
          thisDevice={notifications.thisDevice}
          reload={notifications.reload}
        />
      )}
    </Page>
  );
}
