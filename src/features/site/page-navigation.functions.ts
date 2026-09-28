import { createServerFn } from "@tanstack/react-start";
import { websiteDb } from "@/shared/server/db.server";

export const getPublicPageLinks = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await websiteDb().customPage.findMany({
      where: { status: "PUBLISHED", visibility: "PUBLIC", showInNavigation: true },
      select: { slug: true, title: true, navigationLabel: true },
      orderBy: { title: "asc" },
      take: 20,
    });
  } catch {
    return [];
  }
});
