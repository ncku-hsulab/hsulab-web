import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { authoredBy, identityLevel } from "@/features/auth/server/permissions.server";
import type { WebsiteLevel } from "@/features/auth/lib/website-level";
import { websiteDb } from "@/server/db.server";

type Count = { total: number; drafts: number };

/**
 * Per-kind counts for the content hub. Editors count everything; members count only the blog
 * posts and research outputs they author, and get no news or page counts.
 */
export const getContentOverview = createServerFn({ method: "GET" }).handler(
  async (): Promise<
    | {
        state: "ready";
        level: WebsiteLevel;
        blog: Count;
        news: Count | null;
        page: Count | null;
        publications: Count;
      }
    | { state: "forbidden" }
  > => {
    setResponseHeader("Cache-Control", "private, no-store");
    const identity = await currentIdentity();
    const level = identityLevel(identity);
    if (!level || identity?.state !== "authenticated" || !identity.member)
      return { state: "forbidden" };
    const own = level === "member" ? authoredBy(identity.member.id) : {};
    const db = websiteDb();
    const posts = (kind: "BLOG" | "NEWS") =>
      Promise.all([
        db.post.count({ where: { kind, ...own } }),
        db.post.count({ where: { kind, status: "DRAFT", ...own } }),
      ]).then(([total, drafts]) => ({ total, drafts }));
    const outputs = Promise.all([
      db.publication.count({ where: own }),
      db.publication.count({ where: { status: "DRAFT", ...own } }),
    ]).then(([total, drafts]) => ({ total, drafts }));
    if (level === "member")
      return {
        state: "ready",
        level,
        blog: await posts("BLOG"),
        news: null,
        page: null,
        publications: await outputs,
      };
    const [blog, news, pages, pageDrafts, publications] = await Promise.all([
      posts("BLOG"),
      posts("NEWS"),
      db.customPage.count(),
      db.customPage.count({ where: { status: "DRAFT" } }),
      outputs,
    ]);
    return {
      state: "ready",
      level,
      blog,
      news,
      page: { total: pages, drafts: pageDrafts },
      publications,
    };
  },
);
