import assert from "node:assert/strict";
import test from "node:test";
import { menuPageLimit, menuPages } from "../src/features/site/lib/menu-pages.ts";

const row = (slug, menuPlacement, menuPosition, title = slug, navigationLabel = null) => ({
  slug,
  title,
  navigationLabel,
  menuPlacement,
  menuPosition,
});

test("menu pages drop NONE and keep each page's placement", () => {
  assert.deepEqual(
    menuPages([row("hidden", "NONE", 0), row("rules", "MAIN", 0), row("cup", "GROUP", 0)]),
    [
      { slug: "cup", label: "cup", placement: "GROUP" },
      { slug: "rules", label: "rules", placement: "MAIN" },
    ],
  );
});

test("menu pages order by position, then label; the navigation label wins over the title", () => {
  const pages = menuPages([
    row("late", "GROUP", 5, "Alpha"),
    row("b", "GROUP", 1, "Bravo"),
    row("a", "GROUP", 1, "Zulu", "Alpha"),
    row("blank", "MAIN", 0, "Title", "   "),
  ]);
  assert.deepEqual(
    pages.map((page) => [page.slug, page.label]),
    [
      ["blank", "Title"],
      ["a", "Alpha"],
      ["b", "Bravo"],
      ["late", "Alpha"],
    ],
  );
});

test("menu pages never exceed the menu limit", () => {
  const rows = Array.from({ length: menuPageLimit + 5 }, (_, index) =>
    row(`page-${index}`, "GROUP", index),
  );
  const pages = menuPages(rows);
  assert.equal(pages.length, menuPageLimit);
  assert.equal(pages.at(-1).slug, `page-${menuPageLimit - 1}`);
});
