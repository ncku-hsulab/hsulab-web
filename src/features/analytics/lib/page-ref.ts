/**
 * What a counted path is, so analytics lists can name pages instead of printing URLs.
 * Pure: the route patterns of the public site. The server looks up titles and names for
 * the detail kinds (see page-labels.server.ts).
 */

export type PageLang = "zh" | "en";

/**
 * A path as the analytics page shows it: what kind of page (「成員」, 「研究成果」…) for detail
 * pages, its name when known, its language and the path. Section pages carry only a name.
 */
export type PageRef = {
  path: string;
  kind: string | null;
  label: string | null;
  lang: PageLang | null;
};

export type DetailKind = "member" | "publication" | "news" | "blog" | "series" | "page";

export type PathTarget =
  | { kind: "static"; lang: PageLang | null; label: string }
  | { kind: DetailKind; lang: PageLang; slug: string };

const sections: Record<string, string> = {
  "": "首頁",
  research: "研究",
  publications: "成果",
  news: "消息",
  blogs: "部落格",
  "blogs/series": "部落格系列",
  members: "成員",
  search: "搜尋",
  brand: "品牌素材",
  "brand/explore": "品牌素材探索",
};

/** How each detail kind reads before its name: 「成員 · 徐禕佑」. */
export const detailKindNames: Record<DetailKind, string> = {
  member: "成員",
  publication: "研究成果",
  news: "消息",
  blog: "文章",
  series: "系列",
  page: "頁面",
};

const details: [RegExp, DetailKind][] = [
  [/^publications\/([^/]+)$/, "publication"],
  [/^members\/([^/]+)$/, "member"],
  [/^news\/([^/]+)$/, "news"],
  [/^blogs\/series\/([^/]+)$/, "series"],
  [/^blogs\/([^/]+)$/, "blog"],
  [/^pages\/([^/]+)$/, "page"],
];

/** Drops the query, fragment and a trailing slash; Umami stores paths without a query. */
export function normalizePath(path: string): string {
  const bare = path.split(/[?#]/)[0] || "/";
  return bare.length > 1 ? bare.replace(/\/+$/, "") || "/" : bare;
}

/** The public page a path belongs to, or null for anything else. */
export function pathTarget(path: string): PathTarget | null {
  const clean = normalizePath(path);
  if (clean === "/") return { kind: "static", lang: null, label: "首頁" };
  const match = /^\/(zh|en)(?:\/(.*))?$/.exec(clean);
  if (!match) return null;
  const lang: PageLang = match[1] === "en" ? "en" : "zh";
  const rest = match[2] ?? "";
  const section = sections[rest];
  if (section) return { kind: "static", lang, label: section };
  for (const [pattern, kind] of details) {
    const slug = pattern.exec(rest)?.[1];
    if (slug) {
      try {
        return { kind, lang, slug: decodeURIComponent(slug) };
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** A path's ref without database names: static pages are named, the rest show the path. */
export function staticRef(path: string): PageRef {
  const target = pathTarget(path);
  return {
    path,
    kind: target && target.kind !== "static" ? detailKindNames[target.kind] : null,
    label: target?.kind === "static" ? target.label : null,
    lang: target?.lang ?? null,
  };
}

/** Article and publication pages, where read depth is measured. */
export const isReadablePath = (path: string) => {
  const kind = pathTarget(path)?.kind;
  return kind === "news" || kind === "blog" || kind === "publication";
};
