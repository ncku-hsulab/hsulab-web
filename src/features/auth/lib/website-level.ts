/**
 * Website roles are hierarchical: an administrator can do everything an editor can, and an
 * editor everything a member can. Pure, so the server checks and the workspace UI agree.
 */
export type WebsiteLevel = "member" | "editor" | "admin";

const rank: Record<WebsiteLevel, number> = { member: 1, editor: 2, admin: 3 };

/** The highest level among verified website roles, or null when none is assigned. */
export function websiteLevel(roles: readonly string[]): WebsiteLevel | null {
  if (roles.includes("admin")) return "admin";
  if (roles.includes("editor")) return "editor";
  if (roles.includes("member")) return "member";
  return null;
}

export function hasLevel(level: WebsiteLevel | null | undefined, minimum: WebsiteLevel): boolean {
  return Boolean(level) && rank[level as WebsiteLevel] >= rank[minimum];
}

export const levelLabels: Record<WebsiteLevel, string> = {
  admin: "網站管理員",
  editor: "編輯",
  member: "實驗室成員",
};
