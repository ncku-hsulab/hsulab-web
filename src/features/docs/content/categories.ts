import type { CategoryList } from "@/features/docs/source";

/**
 * The 說明 categories, in order. A topic's `category` must be one of these ids (the checks fail
 * otherwise); `topics` orders the topics inside a category, and unlisted ones follow by title.
 */
export const categories: CategoryList = [
  {
    id: "me",
    title: "個人",
    summary: "你的公開頁、行事曆與預約。",
    topics: ["profile", "booking"],
  },
  {
    id: "content",
    title: "內容",
    summary: "文章、最新消息、自訂頁面與研究成果。",
    topics: ["posts"],
  },
  {
    id: "tools",
    title: "工具",
    summary: "在終端機管理網站內容。",
    topics: ["cli"],
  },
];
