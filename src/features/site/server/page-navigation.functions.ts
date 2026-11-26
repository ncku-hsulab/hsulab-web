import { createServerFn } from "@tanstack/react-start";
import { websiteDb } from "@/server/db.server";
import { menuPageLimit, menuPages } from "@/features/site/lib/menu-pages";

export const getPublicPageLinks = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const rows = await websiteDb().customPage.findMany({
      where: { status: "PUBLISHED", visibility: "PUBLIC", menuPlacement: { not: "NONE" } },
      select: {
        slug: true,
        title: true,
        navigationLabel: true,
        menuPlacement: true,
        menuPosition: true,
      },
      orderBy: [{ menuPosition: "asc" }, { title: "asc" }],
      take: menuPageLimit,
    });
    return menuPages(rows);
  } catch {
    return [];
  }
});
