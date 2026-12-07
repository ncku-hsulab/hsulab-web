import type { StatusTone } from "@ncku-hsulab/ui/status-text";

/**
 * An item's state in a word: 草稿, 已發布, or 有未發布的變更. Only the off-normal one has a
 * colour (DESIGN.md §6): drafts and published items are both normal.
 */
export function contentState(
  status: string | undefined,
  changes: boolean,
): { label: string; tone: StatusTone } {
  if (status !== "PUBLISHED") return { label: "草稿", tone: "quiet" };
  return changes ? { label: "有未發布的變更", tone: "warn" } : { label: "已發布", tone: "quiet" };
}
