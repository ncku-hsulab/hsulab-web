import { useLocation } from "@tanstack/react-router";
import { useEffect } from "react";
import { recordPageView } from "@/features/site/server/page-views.functions";
const sections = [
  "research",
  "publications",
  "news",
  "blogs",
  "members",
  "pages",
  "search",
] as const;
export function PageViewTracker() {
  const path = useLocation({ select: (location) => location.pathname });
  useEffect(() => {
    const first = path.split("/")[1];
    const section = path === "/" ? "/" : sections.find((value) => value === first);
    if (!section) return;
    // Count at most one view of a path per tab per day, without an identifying cookie.
    try {
      const key = `hsulab:view:${new Date().toISOString().slice(0, 10)}:${path}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* Storage is optional. */
    }
    void recordPageView({ data: { section } }).catch(() => undefined);
  }, [path]);
  return null;
}
