import { websiteDb } from "@/server/db.server";
import {
  detailKindNames,
  pathTarget,
  staticRef,
  type DetailKind,
  type PageLang,
  type PageRef,
} from "@/features/analytics/lib/page-ref";

/**
 * Names for counted paths: member names, publication and post titles, series and custom
 * page titles, looked up by their current slug with at most one query per kind. A path that
 * matches nothing keeps showing its path. Admin-only data (drafts are named too).
 */

export type PathLabeler = (paths: Iterable<string>) => Promise<Map<string, PageRef>>;

type Wanted = Map<DetailKind, Set<string>>;
type Names = Map<string, { zh: string; en: string | null }>;

const pick = (names: { zh: string; en: string | null } | undefined, lang: PageLang) =>
  names ? (lang === "en" ? names.en || names.zh : names.zh) : null;

async function lookup(wanted: Wanted): Promise<Map<DetailKind, Names>> {
  const db = websiteDb();
  const slugs = (kind: DetailKind) => [...(wanted.get(kind) ?? [])];
  const found = new Map<DetailKind, Names>();
  const tasks: Promise<void>[] = [];
  const add = (kind: DetailKind, rows: { slug: string; zh: string; en: string | null }[]) => {
    const names: Names = found.get(kind) ?? new Map();
    for (const row of rows) if (!names.has(row.slug)) names.set(row.slug, row);
    found.set(kind, names);
  };
  if (wanted.has("member"))
    tasks.push(
      db.member
        .findMany({
          where: { slug: { in: slugs("member") } },
          select: { slug: true, displayName: true, displayNameEn: true },
        })
        .then((rows) =>
          add(
            "member",
            rows.map((row) => ({ slug: row.slug, zh: row.displayName, en: row.displayNameEn })),
          ),
        ),
    );
  if (wanted.has("publication"))
    tasks.push(
      db.publication
        .findMany({
          where: { slug: { in: slugs("publication") } },
          select: { slug: true, title: true, titleEn: true },
        })
        .then((rows) =>
          add(
            "publication",
            rows.map((row) => ({ slug: row.slug, zh: row.title, en: row.titleEn })),
          ),
        ),
    );
  const postSlugs = [...slugs("news"), ...slugs("blog")];
  if (postSlugs.length)
    tasks.push(
      db.post
        .findMany({
          where: { slug: { in: postSlugs } },
          select: { slug: true, kind: true, locale: true, title: true },
          // Chinese first, so a post's Chinese title is the fallback for its English path.
          orderBy: { locale: "asc" },
        })
        .then((rows) => {
          for (const kind of ["news", "blog"] as const) {
            const names: Names = new Map();
            for (const row of rows.filter(
              (post) => post.kind === (kind === "news" ? "NEWS" : "BLOG"),
            )) {
              const entry = names.get(row.slug) ?? { zh: row.title, en: null };
              if (row.locale === "EN") entry.en = row.title;
              else entry.zh = row.title;
              names.set(row.slug, entry);
            }
            found.set(kind, names);
          }
        }),
    );
  if (wanted.has("series"))
    tasks.push(
      db.postSeries
        .findMany({
          where: { slug: { in: slugs("series") } },
          select: { slug: true, titleZh: true, titleEn: true },
        })
        .then((rows) =>
          add(
            "series",
            rows.map((row) => ({ slug: row.slug, zh: row.titleZh, en: row.titleEn })),
          ),
        ),
    );
  if (wanted.has("page"))
    tasks.push(
      db.customPage
        .findMany({ where: { slug: { in: slugs("page") } }, select: { slug: true, title: true } })
        .then((rows) =>
          add(
            "page",
            rows.map((row) => ({ slug: row.slug, zh: row.title, en: null })),
          ),
        ),
    );
  await Promise.all(tasks);
  return found;
}

/** Labels every path; when the database cannot be read, static pages are still named. */
export const labelPaths: PathLabeler = async (paths) => {
  const unique = [...new Set(paths)];
  const wanted: Wanted = new Map();
  for (const path of unique) {
    const target = pathTarget(path);
    if (!target || target.kind === "static") continue;
    const slugs = wanted.get(target.kind) ?? new Set();
    slugs.add(target.slug);
    wanted.set(target.kind, slugs);
  }
  let names = new Map<DetailKind, Names>();
  if (wanted.size)
    try {
      names = await lookup(wanted);
    } catch (error) {
      console.error(
        "Website analytics: page names unavailable:",
        error instanceof Error ? error.message.slice(0, 200) : "unknown",
      );
    }
  const refs = new Map<string, PageRef>();
  for (const path of unique) {
    const target = pathTarget(path);
    if (!target || target.kind === "static") {
      refs.set(path, staticRef(path));
      continue;
    }
    refs.set(path, {
      path,
      kind: detailKindNames[target.kind],
      label: pick(names.get(target.kind)?.get(target.slug), target.lang),
      lang: target.lang,
    });
  }
  return refs;
};
