/** Custom pages the public menu shows: top level (after 成員) or in the "Events & pages" group. */
export type MenuPlacement = "NONE" | "MAIN" | "GROUP";
export type MenuPage = { slug: string; label: string; placement: "MAIN" | "GROUP" };
export type MenuPageRow = {
  slug: string;
  title: string;
  navigationLabel: string | null;
  menuPlacement: MenuPlacement;
  menuPosition: number;
};

export const menuPageLimit = 20;
export const menuPositionMax = 999;

/** Menu order: the editor's position first, then the label, so ties stay predictable. */
export function menuPages(rows: readonly MenuPageRow[]): MenuPage[] {
  return rows
    .filter((row) => row.menuPlacement !== "NONE")
    .map((row) => ({
      slug: row.slug,
      label: row.navigationLabel?.trim() || row.title,
      placement: row.menuPlacement as MenuPage["placement"],
      position: row.menuPosition,
    }))
    .sort((a, b) => a.position - b.position || a.label.localeCompare(b.label, "zh-Hant"))
    .slice(0, menuPageLimit)
    .map(({ position: _position, ...page }) => page);
}
