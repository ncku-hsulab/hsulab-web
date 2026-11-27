/**
 * The research-output list's search, filters and sort as they appear in the URL
 * (`/workspace/publications?q=…&sort=…`), and the keyset order each sort pages by.
 * Defaults stay out of the URL, so the plain list keeps a plain address.
 */

export const publicationTypes = [
  "JOURNAL_ARTICLE",
  "CONFERENCE_PAPER",
  "RESEARCH",
  "RESEARCH_UPDATE",
  "PROJECT",
] as const;
export type PublicationTypeKey = (typeof publicationTypes)[number];

export const publicationSorts = ["year-desc", "year-asc", "updated", "title"] as const;
export type PublicationSort = (typeof publicationSorts)[number];
export const defaultPublicationSort: PublicationSort = "year-desc";
export const publicationSortLabels: Record<PublicationSort, string> = {
  "year-desc": "年份新→舊",
  "year-asc": "年份舊→新",
  updated: "最近更新",
  title: "標題 A→Z",
};

/** Every filter the list applies; what the server function receives besides the cursor. */
export type PublicationFilters = {
  query: string;
  status: "all" | "DRAFT" | "PUBLISHED";
  type: "all" | PublicationTypeKey;
  showcase: "all" | "yes" | "no";
  mine: boolean;
  sort: PublicationSort;
};

/** The URL form: short keys, defaults left out. */
export type PublicationSearch = {
  q?: string;
  sort?: PublicationSort;
  type?: PublicationTypeKey;
  status?: "DRAFT" | "PUBLISHED";
  showcase?: "yes" | "no";
  scope?: "all";
  /** Opens this output's editor; `section=authors` also opens its author list. */
  edit?: string;
  section?: "authors";
};

export const defaultPublicationFilters: PublicationFilters = {
  query: "",
  status: "all",
  type: "all",
  showcase: "all",
  mine: true,
  sort: defaultPublicationSort,
};

const QUERY_MAX = 100;
const idPattern = /^[A-Za-z0-9_-]{8,128}$/;
const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (values as readonly string[]).includes(value);

/** Validates untrusted search params; anything unknown or malformed is dropped. */
export function parsePublicationSearch(search: Record<string, unknown>): PublicationSearch {
  const parsed: PublicationSearch = {};
  // Numbers and other JSON values arrive parsed; only text is a query.
  if (typeof search.q === "string") {
    const query = search.q.trim().slice(0, QUERY_MAX);
    if (query) parsed.q = query;
  }
  if (oneOf(publicationSorts, search.sort) && search.sort !== defaultPublicationSort)
    parsed.sort = search.sort;
  if (oneOf(publicationTypes, search.type)) parsed.type = search.type;
  if (search.status === "DRAFT" || search.status === "PUBLISHED") parsed.status = search.status;
  if (search.showcase === "yes" || search.showcase === "no") parsed.showcase = search.showcase;
  if (search.scope === "all") parsed.scope = "all";
  if (typeof search.edit === "string" && idPattern.test(search.edit)) {
    parsed.edit = search.edit;
    if (search.section === "authors") parsed.section = "authors";
  }
  return parsed;
}

/** The filters a parsed URL asks for. */
export function filtersFromSearch(search: PublicationSearch): PublicationFilters {
  return {
    query: search.q ?? "",
    status: search.status ?? "all",
    type: search.type ?? "all",
    showcase: search.showcase ?? "all",
    mine: search.scope !== "all",
    sort: search.sort ?? defaultPublicationSort,
  };
}

/** The URL form of applied filters (no editor keys). */
export function searchFromFilters(filters: PublicationFilters): PublicationSearch {
  const query = filters.query.trim().slice(0, QUERY_MAX);
  return {
    ...(query ? { q: query } : {}),
    ...(filters.sort !== defaultPublicationSort ? { sort: filters.sort } : {}),
    ...(filters.type !== "all" ? { type: filters.type } : {}),
    ...(filters.status !== "all" ? { status: filters.status } : {}),
    ...(filters.showcase !== "all" ? { showcase: filters.showcase } : {}),
    ...(filters.mine ? {} : { scope: "all" as const }),
  };
}

/** Where the next page starts: the last row's sort keys. */
export type PublicationCursor = { id: string; updatedAt: string; year: number; title: string };

type Direction = "asc" | "desc";
type OrderKey = "year" | "updatedAt" | "title" | "id";

/** Sort keys in order; every list ends on `id`, so rows never tie and paging is stable. */
export function publicationOrderKeys(sort: PublicationSort): [OrderKey, Direction][] {
  switch (sort) {
    case "year-desc":
      return [
        ["year", "desc"],
        ["updatedAt", "desc"],
        ["id", "desc"],
      ];
    case "year-asc":
      return [
        ["year", "asc"],
        ["updatedAt", "desc"],
        ["id", "desc"],
      ];
    case "title":
      return [
        ["title", "asc"],
        ["id", "asc"],
      ];
    case "updated":
      return [
        ["updatedAt", "desc"],
        ["id", "desc"],
      ];
  }
}

/** Prisma `orderBy` for a sort. */
export function publicationOrderBy(sort: PublicationSort) {
  return publicationOrderKeys(sort).map(([key, direction]) => ({ [key]: direction }));
}

/**
 * Prisma `where` for rows after the cursor in the sort's order: for keys k1…kn,
 * (k1 past) OR (k1 = and k2 past) OR … Built as plain objects for Prisma to bind.
 */
export function publicationAfter(sort: PublicationSort, cursor: PublicationCursor) {
  const keys = publicationOrderKeys(sort);
  const value = (key: OrderKey) => (key === "updatedAt" ? new Date(cursor.updatedAt) : cursor[key]);
  return {
    OR: keys.map(([key, direction], index) => ({
      ...Object.fromEntries(keys.slice(0, index).map(([equal]) => [equal, value(equal)])),
      [key]: { [direction === "asc" ? "gt" : "lt"]: value(key) },
    })),
  };
}
