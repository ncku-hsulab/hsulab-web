import type { z } from "zod";

/**
 * The notification topic registry's types (NOTIFICATIONS-DESIGN.md §2). A feature defines
 * each topic once in code; `notify()` writes it and the delivery worker, inbox and push
 * action endpoint read it back by key from the catalog.
 */

export type Channel = "inbox" | "email" | "push";
export const channels: readonly Channel[] = ["inbox", "email", "push"];

export type Locale = "zh-Hant" | "en";

export type Category =
  | "invitation"
  | "booking"
  | "reminder"
  | "collaboration"
  | "membership"
  | "system";

export type CategoryInfo = {
  label: string;
  hint: string;
  defaults: Record<Channel, boolean>;
  /** Only this website level and above receive (and see the switches of) this category. */
  minLevel?: "editor" | "admin";
};

/** Preference groups shown as the rows of the 個人設定 matrix. */
export const categories: Record<Category, CategoryInfo> = {
  invitation: {
    label: "收到邀請",
    hint: "有人邀請你參加會議",
    defaults: { inbox: true, email: true, push: true },
  },
  booking: {
    label: "結果與變更",
    hint: "預約被接受、婉拒、取消、撤回或逾期",
    defaults: { inbox: true, email: true, push: true },
  },
  reminder: {
    label: "行程提醒",
    hint: "依每個行程設定的提醒時間",
    defaults: { inbox: true, email: false, push: true },
  },
  collaboration: {
    label: "內容協作",
    hint: "共同作者、他人修改、發布與精選",
    defaults: { inbox: true, email: false, push: false },
  },
  membership: {
    label: "成員",
    hint: "新成員綁定帳號（管理員）",
    defaults: { inbox: true, email: true, push: false },
    minLevel: "admin",
  },
  system: {
    label: "系統告警",
    hint: "寄信或推播持續失敗（管理員）",
    defaults: { inbox: true, email: true, push: false },
    minLevel: "admin",
  },
};
export const categoryKeys = Object.keys(categories) as Category[];
export const isCategory = (value: string): value is Category =>
  Object.prototype.hasOwnProperty.call(categories, value);

export type Subject = { type: string; id: string };

/** What a topic needs to know about who reads it. */
export type RenderContext = {
  recipientId: string;
  /** The recipient's time zone for dates in the text. */
  timeZone: string;
  /** The actor's current display name, or null (removed, or no actor). */
  actorName: string | null;
  /** Absolute deep link (email); push and inbox use the stored site-relative url. */
  absoluteUrl: string;
};

export type Rendered = {
  title: string;
  body: string;
  /** Email body; defaults to title, body and the link. */
  text?: string;
};

export type ActionContext = {
  recipientId: string;
  subject: Subject;
};

export type TopicAction = {
  /** The button label. */
  title: string;
  /** Shown as the follow-up notification when it worked, e.g. "已接受". */
  done: string;
  /**
   * Re-checks on the server that the recipient may still do it right now (e.g. the
   * invitation is theirs and still open). The executor must check again atomically.
   */
  authorize: (context: ActionContext) => Promise<boolean>;
  /** Performs it; throws when it cannot be done (the push then opens the page instead). */
  run: (context: ActionContext) => Promise<void>;
};

export type TopicDefinition<Data> = {
  key: string;
  category: Category;
  /** Per channel; falls back to the category's defaults. */
  defaults?: Partial<Record<Channel, boolean>>;
  /** Channels that cannot be turned off (security topics). */
  required?: readonly Channel[];
  /** Validates stored data before rendering; rows that fail are not delivered. */
  data: z.ZodType<Data>;
  /** Site-relative deep link, e.g. /workspace/calendar?booking=… */
  url: (subject: Subject, data: Data) => string;
  render: (locale: Locale, data: Data, context: RenderContext) => Rendered;
  /** One visible push per tag; newer news replaces older. */
  tag?: (subject: Subject, data: Data) => string;
  actions?: Record<string, TopicAction>;
};

export type Topic<Data = unknown> = TopicDefinition<Data>;

export function defineTopic<Data>(definition: TopicDefinition<Data>): Topic<Data> {
  if (!/^[a-z]+(\.[a-z_]+)+$/.test(definition.key)) throw new Error("Invalid topic key");
  return definition;
}

/** Whether a channel is on for a topic: required, the saved switch, or the default. */
export function channelEnabled(
  topic: Pick<Topic, "category" | "defaults" | "required">,
  channel: Channel,
  saved: Partial<Record<Channel, boolean>> | undefined,
): boolean {
  if (topic.required?.includes(channel)) return true;
  return (
    saved?.[channel] ?? topic.defaults?.[channel] ?? categories[topic.category].defaults[channel]
  );
}
