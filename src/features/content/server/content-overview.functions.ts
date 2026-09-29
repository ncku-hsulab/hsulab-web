import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { websiteDb } from "@/server/db.server";

type Count = { total: number; drafts: number };

/** Per-kind counts for the content hub; administrators only. */
export const getContentOverview = createServerFn({ method: "GET" }).handler(
  async (): Promise<
    | { state: "ready"; blog: Count; news: Count; page: Count; publications: Count }
    | { state: "forbidden" }
  > => {
    setResponseHeader("Cache-Control", "private, no-store");
    const identity = await currentIdentity();
    if (identity?.state !== "authenticated" || !identity.roles.includes("admin"))
      return { state: "forbidden" };
    const db = websiteDb();
    const posts = (kind: "BLOG" | "NEWS") =>
      Promise.all([
        db.post.count({ where: { kind } }),
        db.post.count({ where: { kind, status: "DRAFT" } }),
      ]).then(([total, drafts]) => ({ total, drafts }));
    const [blog, news, pages, pageDrafts, publications, publicationDrafts] = await Promise.all([
      posts("BLOG"),
      posts("NEWS"),
      db.customPage.count(),
      db.customPage.count({ where: { status: "DRAFT" } }),
      db.publication.count(),
      db.publication.count({ where: { status: "DRAFT" } }),
    ]);
    return {
      state: "ready",
      blog,
      news,
      page: { total: pages, drafts: pageDrafts },
      publications: { total: publications, drafts: publicationDrafts },
    };
  },
);
