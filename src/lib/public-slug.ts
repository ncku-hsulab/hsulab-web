/**
 * Readable public addresses for members (/members/bo-an-chen) and research outputs
 * (/publications/2026-frozen-detector-cluster-level-late-fusion). Pure, so the admin forms
 * suggest the same value the server would generate. The SQL backfill in
 * prisma/migrations/202611280005_public_slugs follows the same rules for plain ASCII text.
 */

import { ID_PATTERN } from "./ids";

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX = 60;

/** Addresses a slug may not take (route words and ones that read as system pages). */
export const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "edit",
  "index",
  "media",
  "new",
  "search",
  "workspace",
]);

// Small words that carry little meaning at the start of a title's address.
const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "for",
  "from",
  "in",
  "into",
  "is",
  "of",
  "on",
  "or",
  "the",
  "to",
  "using",
  "via",
  "with",
]);

/** Lowercase ASCII words: accents folded (é → e), everything else a separator. */
export function slugWords(text: string | null | undefined): string[] {
  return (text ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Joins words with hyphens, stopping before the limit (never cutting a word). */
function joinWithin(words: string[], max = SLUG_MAX) {
  let slug = "";
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word;
    if (next.length > max) break;
    slug = next;
  }
  return slug;
}

/** The last 8 characters of a CUID: the random part, so it is unique in practice. */
const idTail = (id: string) =>
  id
    .slice(-8)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "x";

/** From the English name ("Bo-An Chen" → "bo-an-chen"); members without one get member-<id>. */
export function memberSlugBase(nameEn: string | null | undefined, id: string): string {
  const slug = joinWithin(slugWords(nameEn));
  return slug && !RESERVED_SLUGS.has(slug) ? slug : `member-${idTail(id)}`;
}

/**
 * Year and the first six meaningful words of the English (or original) title. A title with
 * no Latin words (Chinese only) gets <year>-<id>.
 */
export function publicationSlugBase(
  input: { year: number; title: string; titleEn?: string | null },
  id: string,
): string {
  const words = slugWords(input.titleEn || input.title);
  const meaningful = words.filter((word) => !STOPWORDS.has(word));
  const chosen = (meaningful.length ? meaningful : words).slice(0, 6);
  const tail = joinWithin(chosen, SLUG_MAX - 5);
  return `${input.year}-${tail || idTail(id)}`;
}

/** base, base-2, base-3, … : the first one `taken` says is free. */
export async function uniqueSlug(
  base: string,
  taken: (slug: string) => Promise<boolean> | boolean,
): Promise<string> {
  for (let n = 1; n < 1000; n++) {
    const suffix = n === 1 ? "" : `-${n}`;
    const candidate = `${base.slice(0, SLUG_MAX - suffix.length).replace(/-+$/, "")}${suffix}`;
    if (!(await taken(candidate))) return candidate;
  }
  throw new Error("No free slug");
}

/** Why an edited slug is refused, or null when its shape is acceptable. */
export function slugProblem(slug: string): "INVALID" | "RESERVED" | null {
  if (slug.length > SLUG_MAX || !SLUG_PATTERN.test(slug)) return "INVALID";
  // An id-shaped slug would be ambiguous with the id fallback in the public routes.
  if (ID_PATTERN.test(slug)) return "RESERVED";
  if (RESERVED_SLUGS.has(slug)) return "RESERVED";
  return null;
}
