/**
 * What differs between the Portal and the website: where the docs live and who they are written
 * for. Everything else in `features/docs` outside `content/` and `ui/` is the same in both
 * repositories.
 */
export const DOCS_BASE = "/workspace/docs";
export const DOCS_TITLE = "說明";

/** Who a topic is written for; a label and a search filter, never an access rule. */
export const AUDIENCES = ["member", "editor", "admin"] as const;
export const audienceLabels: Record<(typeof AUDIENCES)[number], string> = {
  member: "實驗室成員",
  editor: "編輯",
  admin: "網站管理員",
};

/**
 * The tours 「帶我做一次」 may start: each one's title and first page (features/tour/lib/tours.ts
 * on the getting-started branch).
 */
export const TOURS = {
  "booking.create": { title: "發起預約與看行事曆", start: "/workspace/calendar" },
  "profile.update": { title: "更新大頭貼與公開頁", start: "/workspace/profile" },
  "post.write": { title: "發一篇文章", start: "/workspace/content?kind=blog" },
  "publication.add": { title: "新增發表物", start: "/workspace/publications" },
} as const satisfies Record<string, { title: string; start: string }>;
