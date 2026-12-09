/** What the visitor is: anonymous, unable to tell (identity service down), signed in without a website role, or signed in with one. */
export type PageAccess = "anonymous" | "unavailable" | "no-role" | "signed-in";

export type PageReadState<T> =
  | { state: "ready"; item: T }
  | { state: "login" }
  | { state: "not-found" }
  | { state: "unavailable" };

/**
 * What a visitor may see for a page slug. An anonymous visitor gets the same answer for a missing
 * slug and for an internal one, so a sign-in prompt reveals nothing about which pages exist.
 */
export function pageReadState<T extends { visibility: string }>(
  item: T | null,
  access: PageAccess,
): PageReadState<T> {
  if (item && item.visibility !== "INTERNAL") return { state: "ready", item };
  if (access === "anonymous") return { state: "login" };
  if (!item) return { state: "not-found" };
  if (access === "unavailable") return { state: "unavailable" };
  // Any signed-in website role (member, editor or administrator) reads internal pages.
  if (access === "no-role") return { state: "not-found" };
  return { state: "ready", item };
}
