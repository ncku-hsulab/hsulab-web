/** One-line states for the settings: is the feed subscribed, are notifications on. */
export type FeedState = { path: string | null; lastReadAt: string | null } | null | undefined;
export type NotificationState = {
  /** The category × channel switches. */
  matrix: { channels: { email: boolean; push: boolean } }[];
  email: string | null;
  emailAvailable: boolean;
  devices: unknown[];
} | null;
export type Status = { text: string; on: boolean };

const when = (iso: string) =>
  new Date(iso).toLocaleString("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

export function feedStatus(feed: FeedState): Status | null {
  if (feed === undefined) return null;
  if (!feed) return { text: "未訂閱", on: false };
  if (feed.lastReadAt) return { text: `已訂閱，最近同步 ${when(feed.lastReadAt)}`, on: true };
  return { text: "已建立連結，還沒有行事曆來同步", on: false };
}

export function notificationStatus(settings: NotificationState): Status | null {
  if (!settings) return null;
  const any = (channel: "email" | "push") => settings.matrix.some((row) => row.channels[channel]);
  const email = settings.emailAvailable && Boolean(settings.email) && any("email");
  const devices = settings.devices.length;
  const push = devices > 0 && any("push");
  if (email && push) return { text: `Email 與推播開啟（${devices} 台裝置）`, on: true };
  if (email) return { text: "Email 開啟，推播未開啟", on: true };
  if (push) return { text: `推播開啟（${devices} 台裝置），Email 未開啟`, on: true };
  return { text: "通知已關閉，只在站內動態顯示", on: false };
}
