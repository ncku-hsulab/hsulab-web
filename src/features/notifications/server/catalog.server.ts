import { bookingTopics, reminderTopic } from "@/features/booking/server/booking-topics";
import {
  authorClaimTopic,
  collaborationTopics,
} from "@/features/content/server/collaboration-topics";
import { memberBoundTopic } from "@/features/members/server/membership-topics";
import type {
  Locale,
  Rendered,
  RenderContext,
  Subject,
  Topic,
} from "@/features/notifications/lib/topic";
import { deliveryFailingTopic } from "./system-topics";

/**
 * Every registered topic by key. The delivery worker, the inbox and the push action
 * endpoint resolve stored rows through this; a feature adds a topic by defining it and
 * listing it here. Stored data is untrusted until the topic's own schema accepts it.
 */
export type RegisteredTopic = Pick<
  Topic,
  "key" | "category" | "defaults" | "required" | "actions"
> & {
  render: (locale: Locale, data: unknown, context: RenderContext) => Rendered | null;
  tag: (subject: Subject, data: unknown) => string | null;
};

function register<Data>(topic: Topic<Data>): RegisteredTopic {
  const parse = (data: unknown) => topic.data.safeParse(data);
  return {
    key: topic.key,
    category: topic.category,
    defaults: topic.defaults,
    required: topic.required,
    actions: topic.actions,
    render(locale, data, context) {
      const parsed = parse(data);
      return parsed.success ? topic.render(locale, parsed.data, context) : null;
    },
    tag(subject, data) {
      const parsed = parse(data);
      return parsed.success && topic.tag ? topic.tag(subject, parsed.data) : null;
    },
  };
}

const byKey = new Map<string, RegisteredTopic>();
for (const topic of [
  ...Object.values(bookingTopics).map((topic) => register(topic)),
  register(reminderTopic),
  ...Object.values(collaborationTopics).map((topic) => register(topic)),
  register(authorClaimTopic),
  register(memberBoundTopic),
  register(deliveryFailingTopic),
]) {
  if (byKey.has(topic.key)) throw new Error(`Duplicate notification topic ${topic.key}`);
  byKey.set(topic.key, topic);
}

export function topicOf(key: string): RegisteredTopic | null {
  return byKey.get(key) ?? null;
}

export const topicKeys = () => [...byKey.keys()];

export function absoluteUrl(path: string) {
  const origin = process.env.WEBSITE_PUBLIC_ORIGIN || "http://localhost:5173";
  return new URL(path, origin).toString();
}

const footer = "— HsuLab 工作區（可在「個人設定」調整通知方式）";

/**
 * Renders a stored notification, or null when its topic is unknown or its data no longer
 * matches the topic's schema (it is then neither shown nor delivered).
 */
export function renderStored(
  row: {
    id: string;
    topic: string;
    data: unknown;
    url: string;
    subjectType: string;
    subjectId: string;
  },
  context: Omit<RenderContext, "absoluteUrl">,
  locale: Locale = "zh-Hant",
) {
  const topic = topicOf(row.topic);
  if (!topic) return null;
  const url = absoluteUrl(row.url);
  const rendered = topic.render(locale, row.data, { ...context, absoluteUrl: url });
  if (!rendered) return null;
  // User text can reach a mail subject: one line, no control characters.
  const title = rendered.title.replace(/[\s\p{Cc}]+/gu, " ").trim();
  return {
    title,
    body: rendered.body,
    text: rendered.text ?? [title, "", rendered.body, "", "查看：", url, "", footer].join("\n"),
    url,
    tag: topic.tag({ type: row.subjectType, id: row.subjectId }, row.data) ?? row.id,
    topic,
  };
}
