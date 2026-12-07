import { Link } from "@tanstack/react-router";
import { Bell, CalendarClock, Link2, UsersRound, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PendingIndicator } from "@ncku-hsulab/ui/loading";
import { getCalendarFeedFn } from "@/features/booking/server/notification.functions";
import { getNotificationSettingsFn } from "@/features/notifications/server/notifications.functions";
import {
  feedStatus,
  notificationStatus,
  type Status,
} from "@/features/notifications/lib/sync-status";
import {
  settingsSections,
  SettingsSectionView,
  type SettingsSection,
} from "@/features/settings/components/settings-sections";
import type { PanelPage } from "./panel";
import { syncDelayNote } from "./sync-timing";
import { DocLink } from "@/features/docs/doc-link";

export type SettingsStep = "settings" | `settings-${SettingsSection}`;

/** Old and current `?settings=` values → the 個人設定 section the sheet opens on. */
const deepLinks: Record<string, SettingsSection> = {
  hours: "calendar",
  calendar: "calendar",
  feed: "permissions",
  permissions: "permissions",
  notify: "notifications",
  notifications: "notifications",
};
export const settingsDeepLink = (value: string | null): SettingsStep | null =>
  value && Object.hasOwn(deepLinks, value) ? `settings-${deepLinks[value]!}` : null;
type Notifications = Awaited<ReturnType<typeof getNotificationSettingsFn>>;
type Feed = Awaited<ReturnType<typeof getCalendarFeedFn>>;

/** Opens one 個人設定 section inside the sheet; the calendar stays where it is. */
function SettingsLink({
  icon: Icon,
  label,
  onOpen,
}: {
  icon: LucideIcon;
  label: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex min-h-13 w-full items-center gap-3 px-3.5 py-2 text-left text-[14px] transition-colors hover:bg-muted/70"
    >
      <span className="grid size-8 place-items-center rounded-lg bg-background text-foreground">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="flex-1">{label}</span>
      <span
        aria-hidden
        className="text-muted-foreground transition-transform group-hover:translate-x-0.5"
      >
        ›
      </span>
    </button>
  );
}

/** A 個人設定 section as a sheet page; leaving it refreshes what the sheet and calendar show. */
function SectionPage({ section, onLeave }: { section: SettingsSection; onLeave: () => void }) {
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  }, [onLeave]);
  useEffect(() => () => leave.current(), []);
  return <SettingsSectionView section={section} />;
}

/** A settings topic with its current state in one line, then its rows. */
function Section({
  title,
  status,
  note,
  tour,
  children,
}: {
  title: string;
  /** A `data-tour` anchor for the guided tour. */
  tour?: string;
  status: Status | null;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section data-tour={tour} className="grid gap-2">
      <div className="px-1">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {/* One quiet line either way (DESIGN.md §6): being on is normal, not good news. While
            it is read, a small spinner in the same place, only past 300 ms. */}
        <p
          aria-live="polite"
          className="mt-0.5 flex min-h-5 items-center text-[13px] text-muted-foreground"
        >
          {status ? status.text : <PendingIndicator pending label="正在讀取" />}
        </p>
      </div>
      <div className="overflow-hidden rounded-2xl bg-muted/45">{children}</div>
      {note && <p className="px-1 text-[12px] leading-relaxed text-muted-foreground">{note}</p>}
    </section>
  );
}

/**
 * The calendar's settings sheet: what subscription and notifications are doing now, and for
 * each the same 個人設定 section, opened as a page inside the sheet (saved to the same place).
 */
export function useCalendarSettings(options: {
  push: (step: SettingsStep) => void;
  onChanged: () => void;
}) {
  const [notifications, setNotifications] = useState<Notifications | null>(null);
  const [feed, setFeed] = useState<Feed | undefined>(undefined);
  const [unread, setUnread] = useState({ feed: false, notifications: false });
  const failedStatus = { text: "暫時讀不到，請稍後再開一次", on: false };
  const load = useCallback(() => {
    setUnread({ feed: false, notifications: false });
    void getNotificationSettingsFn()
      .then(setNotifications)
      .catch(() => setUnread((current) => ({ ...current, notifications: true })));
    void getCalendarFeedFn()
      .then(setFeed)
      .catch(() => setUnread((current) => ({ ...current, feed: true })));
  }, []);

  const { push, onChanged } = options;
  const open = (section: SettingsSection) => () => push(`settings-${section}`);
  const sectionPage = (section: SettingsSection): PanelPage => ({
    key: `settings-${section}`,
    title: settingsSections[section].label,
    info: settingsSections[section].description,
    content: (
      <div className="pt-1 pb-2">
        <SectionPage
          section={section}
          onLeave={() => {
            load();
            if (section === "calendar") onChanged();
          }}
        />
      </div>
    ),
  });
  const pages: Record<SettingsStep, PanelPage> = {
    "settings-notifications": sectionPage("notifications"),
    "settings-permissions": sectionPage("permissions"),
    "settings-calendar": sectionPage("calendar"),
    settings: {
      key: "settings",
      title: "行事曆設定",
      info: (
        <>
          在行事曆上拖曳空白處可直接新增行程；手機請先按住再拖曳。{" "}
          <DocLink topic="booking" variant="info" />
        </>
      ),
      content: (
        <div className="grid gap-6 pt-1">
          <Section
            tour="calendar-settings-feed"
            title="訂閱同步"
            status={unread.feed ? failedStatus : feedStatus(feed)}
            note={syncDelayNote}
          >
            <SettingsLink
              icon={Link2}
              label="加入 iPhone、Mac 或 Google 日曆"
              onOpen={open("permissions")}
            />
          </Section>
          <Section
            tour="calendar-settings-notify"
            title="通知"
            status={unread.notifications ? failedStatus : notificationStatus(notifications)}
          >
            <SettingsLink
              icon={Bell}
              label="Email、推播、勿擾與裝置"
              onOpen={open("notifications")}
            />
          </Section>
          <Section title="成員行事曆" status={{ text: "看別人公開的行程與忙碌時段", on: false }}>
            <Link
              to="/workspace/calendar/members"
              className="group flex min-h-13 w-full items-center gap-3 px-3.5 py-2 text-left text-[14px] transition-colors hover:bg-muted/70"
            >
              <span className="grid size-8 place-items-center rounded-lg bg-background text-foreground">
                <UsersRound className="size-4" aria-hidden />
              </span>
              <span className="flex-1">查看其他成員的行事曆</span>
              <span
                aria-hidden
                className="text-muted-foreground transition-transform group-hover:translate-x-0.5"
              >
                ›
              </span>
            </Link>
          </Section>
          <Section
            tour="calendar-settings-hours"
            title="別人找你約時間"
            status={{ text: "工作時間、休假與預設值", on: false }}
          >
            <SettingsLink
              icon={CalendarClock}
              label="可被預約的時段與行事曆偏好"
              onOpen={open("calendar")}
            />
          </Section>
        </div>
      ),
    },
  };
  return {
    pages,
    /** Read when the settings open, never on every calendar load. */
    load,
  };
}
