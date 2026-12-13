import type { PublicationSort } from "./publication-list-params";

export function matches(name: string, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return needle.length > 0 && name.toLocaleLowerCase().includes(needle);
}

/** Keep author order, including a search match even when it falls outside the preview. */
export function previewAuthors<T extends { name: string }>(
  authors: readonly T[],
  query: string,
  limit: number,
) {
  const hit = authors.findIndex((a) => matches(a.name, query));
  return hit >= limit ? [...authors.slice(0, limit - 1), authors[hit]!] : authors.slice(0, limit);
}

/** Never reorder a cursor page. Title and update-time searches stay in a single section. */
export function publicationGroups<T extends { year: number }>(
  items: readonly T[],
  sort: PublicationSort,
) {
  const byYear = sort === "year-desc" || sort === "year-asc";
  const groups = new Map<number | null, T[]>();
  for (const item of items) {
    const key = byYear ? item.year : null;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.entries()];
}
