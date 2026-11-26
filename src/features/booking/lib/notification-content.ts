/**
 * The words of a booking or reminder notification, shared by email and push. Only the
 * necessary facts: no private calendar data, notes or other members' events. Links
 * open the site (GET only shows; accepting or canceling happens on the page).
 */
export type NotificationFacts = {
  kind:
    | "REQUESTED"
    | "CONFIRMED"
    | "WITHDRAWN"
    | "DECLINED"
    | "CANCELED"
    | "EXPIRED"
    | "RESPONDED"
    | "REMINDER";
  /** The recipient organizes the meeting (vs. being invited to it). */
  organizer: boolean;
  actor: string | null;
  /** RESPONDED: what the actor did. */
  response?: "accepted" | "left" | null;
  title: string;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  /** The recipient's time zone for the text. */
  timeZone: string;
  /** Absolute link to the calendar with this booking or event selected. */
  url: string;
  /** REMINDER: minutes before the start (negative: after an all-day start). */
  reminderMinutes?: number;
  allDay?: boolean;
};

export type NotificationCategory = "requests" | "updates" | "reminders";

export function categoryOf(kind: NotificationFacts["kind"]): NotificationCategory {
  return kind === "REQUESTED" ? "requests" : kind === "REMINDER" ? "reminders" : "updates";
}

function when(facts: NotificationFacts) {
  const date = new Intl.DateTimeFormat("zh-TW", {
    timeZone: facts.timeZone,
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).format(facts.startsAt);
  if (facts.allDay) return `${date}（全天）`;
  const time = new Intl.DateTimeFormat("zh-TW", {
    timeZone: facts.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return `${date} ${time.format(facts.startsAt)}–${time.format(facts.endsAt)}`;
}

function soon(minutes: number) {
  if (minutes <= 0) return "現在開始";
  if (minutes < 60) return `${minutes} 分鐘後開始`;
  if (minutes < 1440) return `${minutes / 60} 小時後開始`;
  return `${Math.round(minutes / 1440)} 天後開始`;
}

export function notificationText(input: NotificationFacts) {
  // User text becomes a mail subject: one line, no control characters.
  const facts = { ...input, title: input.title.replace(/[\s\p{Cc}]+/gu, " ").trim() };
  const who = facts.actor ?? "對方";
  const headline: Record<NotificationFacts["kind"], string> = {
    REQUESTED: `${who}邀請你參加「${facts.title}」`,
    CONFIRMED: facts.organizer ? `「${facts.title}」已確認` : `你已加入「${facts.title}」`,
    WITHDRAWN: `${who}撤回了「${facts.title}」的邀請`,
    DECLINED: `${who}婉拒了「${facts.title}」`,
    CANCELED: `「${facts.title}」已取消`,
    EXPIRED: facts.organizer
      ? `${who}未在期限內回覆「${facts.title}」`
      : `「${facts.title}」的邀請已過期`,
    RESPONDED:
      facts.response === "left"
        ? `${who}退出了「${facts.title}」`
        : `${who}接受了「${facts.title}」`,
    REMINDER: facts.allDay
      ? `今天：${facts.title}`
      : `${facts.title}：${soon(facts.reminderMinutes ?? 0)}`,
  };
  const action: Partial<Record<NotificationFacts["kind"], string>> = {
    REQUESTED: "前往接受或婉拒",
    CONFIRMED: "在網站查看詳情或加入行事曆",
    CANCELED: "訂閱的外部行事曆要等它下次更新才會移除，可能要幾小時",
  };
  const title = headline[facts.kind];
  const body = [when(facts), facts.location].filter(Boolean).join(" · ");
  const text = [
    title,
    "",
    `時間：${when(facts)}`,
    ...(facts.location ? [`地點：${facts.location}`] : []),
    "",
    ...(action[facts.kind] ? [`${action[facts.kind]}：`] : ["查看："]),
    facts.url,
    "",
    "— HsuLab 工作區（可在行事曆的「同步與通知」調整通知方式）",
  ].join("\n");
  return { title, body, subject: `[HsuLab] ${title}`.slice(0, 160), text };
}
