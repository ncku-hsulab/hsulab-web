import { z } from "zod";
import { defineTopic, type Subject } from "@/features/notifications/lib/topic";

// Content collaboration topics, for the member authors of posts and research outputs.
// Co-authorship needs no consent here (an author list is set by whoever edits the item),
// so "added as co-author" is informational and has no accept action.

const contentData = z.object({
  title: z.string().max(300),
  /** blog, news or publication (研究與成果). */
  kind: z.enum(["blog", "news", "publication"]),
});
export type ContentNotificationData = z.infer<typeof contentData>;

const kindName: Record<ContentNotificationData["kind"], string> = {
  blog: "文章",
  news: "消息",
  publication: "成果",
};

export function contentUrl(subject: Subject, data: ContentNotificationData) {
  return data.kind === "publication"
    ? "/workspace/publications"
    : `/workspace/content?${new URLSearchParams({ kind: data.kind, id: subject.id })}`;
}

const clean = (title: string) => title.replace(/[\s\p{Cc}]+/gu, " ").trim() || "（無標題）";

function collaborationTopic(
  key: string,
  headline: (who: string, title: string, kind: string) => string,
  body: string,
) {
  return defineTopic<ContentNotificationData>({
    key,
    category: "collaboration",
    data: contentData,
    url: contentUrl,
    tag: (subject) => `${subject.type}:${subject.id}`,
    render: (_locale, data, context) => ({
      title: headline(context.actorName ?? "有人", clean(data.title), kindName[data.kind]),
      body,
    }),
  });
}

export const collaborationTopics = {
  coauthorAdded: collaborationTopic(
    "collaboration.coauthor_added",
    (who, title, kind) => `${who}把你列為${kind}「${title}」的共同作者`,
    "你的名字會出現在作者列表；可以在網站上一起編輯。",
  ),
  edited: collaborationTopic(
    "collaboration.edited",
    (who, title, kind) => `${who}修改了你共同署名的${kind}「${title}」`,
    "打開看看這次的修改。",
  ),
  published: collaborationTopic(
    "collaboration.published",
    (who, title, kind) => `${who}發布了${kind}「${title}」`,
    "已公開在網站上。",
  ),
  updatePublished: collaborationTopic(
    "collaboration.update_published",
    (who, title, kind) => `${who}發布了${kind}「${title}」的更新`,
    "網站上已換成新版本。",
  ),
  unpublished: collaborationTopic(
    "collaboration.unpublished",
    (who, title, kind) => `${who}將${kind}「${title}」下架`,
    "已改回草稿，網站上不再顯示。",
  ),
  showcased: collaborationTopic(
    "collaboration.showcased",
    (who, title) => `${who}將「${title}」選為精選成果`,
    "會出現在網站的精選成果。",
  ),
};

const authorClaimData = z.object({
  title: z.string().max(300),
  /** The byline name the claimant asks to be linked to. */
  authorName: z.string().max(200),
});
export type AuthorClaimNotificationData = z.infer<typeof authorClaimData>;

/** Approvers hear that someone asked to be linked to an unlinked byline entry. */
export const authorClaimTopic = defineTopic<AuthorClaimNotificationData>({
  key: "collaboration.author_claim",
  category: "collaboration",
  data: authorClaimData,
  url: () => "/workspace/publications",
  tag: (subject) => `${subject.type}:${subject.id}`,
  render: (_locale, data, context) => ({
    title: `${context.actorName ?? "有人"}認領「${clean(data.title)}」的作者「${clean(data.authorName)}」`,
    body: "請到成果頁確認是否為本人。",
  }),
});

/** Edits within the same hour notify once per editor and author. */
export const editWindow = (now = new Date()) => Math.floor(now.getTime() / 3_600_000);
