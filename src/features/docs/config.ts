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

/** The workspace tour's topics (features/tour) that 「帶我做一次」 may start. */
export const TOUR_IDS = [
  "booking",
  "calendar",
  "sync",
  "profile",
  "research",
  "blog",
  "editing",
  "admin",
] as const;
