import { z } from "zod";
import { FixedWindowLimiter } from "@/server/rate-limit.server";

const workSchema = z.object({
  DOI: z.string(),
  type: z.string(),
  title: z.array(z.string()),
  "container-title": z.array(z.string()).optional(),
  author: z
    .array(
      z.object({
        given: z.string().optional(),
        family: z.string().optional(),
        name: z.string().optional(),
      }),
    )
    .optional(),
  issued: z.object({ "date-parts": z.array(z.array(z.number())) }).optional(),
  "published-print": z.object({ "date-parts": z.array(z.array(z.number())) }).optional(),
  published: z.object({ "date-parts": z.array(z.array(z.number())) }).optional(),
  volume: z.string().optional(),
  issue: z.string().optional(),
  page: z.string().optional(),
  "article-number": z.string().optional(),
});

export type CrossrefPaper = {
  doi: string;
  title: string;
  venue: string;
  year: number;
  type: "JOURNAL_ARTICLE" | "CONFERENCE_PAPER" | null;
  authors: string[];
  volume: string | null;
  issue: string | null;
  /** Page range, or the article number when the work has no pages. */
  pages: string | null;
};

/**
 * Volume, issue and pages as the editor accepts them (see publication-admin fields); a value
 * that does not fit is left for the editor to type rather than failing the whole lookup.
 */
function bibliographic(value: string | undefined) {
  const text = value
    ?.replace(/\s+/g, " ")
    .trim()
    .replace(/\s*[-–—]+\s*/g, "–");
  return text && text.length <= 40 && /^[0-9A-Za-z\s.,:–—-]+$/.test(text) ? text : null;
}

export class CrossrefError extends Error {
  constructor(public readonly code: "NOT_FOUND" | "RATE_LIMIT" | "UNSUPPORTED" | "UNAVAILABLE") {
    super(code);
  }
}

const cache = new Map<string, { until: number; paper: CrossrefPaper }>();

// Lookups per member (a member with a lookup in flight waits for it), and a small pool for all
// members together. One member's lookups never make another member's fail for a whole gap.
const lookupsPerMember = new FixedWindowLimiter(20, 60_000);
const maxLookupsInFlight = 4;
const busyMembers = new Set<string>();
let lookupsInFlight = 0;

async function requestWorks(url: URL, member: string): Promise<unknown> {
  if (busyMembers.has(member) || lookupsInFlight >= maxLookupsInFlight)
    throw new CrossrefError("RATE_LIMIT");
  if (lookupsPerMember.take(member)) throw new CrossrefError("RATE_LIMIT");
  busyMembers.add(member);
  lookupsInFlight++;
  try {
    const contact = process.env.CROSSREF_CONTACT_EMAIL;
    if (contact) url.searchParams.set("mailto", contact);
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
      headers: {
        Accept: "application/json",
        "User-Agent": "HsuLab-Website/1.0 (DOI metadata lookup)",
      },
    });
    if (response.status === 404) throw new CrossrefError("NOT_FOUND");
    if (response.status === 429) throw new CrossrefError("RATE_LIMIT");
    if (!response.ok || !response.body) throw new CrossrefError("UNAVAILABLE");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) {
        await reader.cancel();
        throw new CrossrefError("UNSUPPORTED");
      }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
  } catch (error) {
    if (error instanceof CrossrefError) throw error;
    throw new CrossrefError("UNAVAILABLE");
  } finally {
    busyMembers.delete(member);
    lookupsInFlight--;
  }
}

function publicationFromWork(work: z.infer<typeof workSchema>): CrossrefPaper | null {
  const doi = work.DOI.trim().toLowerCase();
  const title = work.title[0]?.replace(/\s+/g, " ").trim() ?? "";
  const chapter = work.type === "book-chapter";
  // For Springer proceedings chapters Crossref can list the series before the volume title.
  const venues = work["container-title"] ?? [];
  const venue = (chapter ? (venues.at(-1) ?? "") : (venues[0] ?? "")).trim();
  const year = (work["published-print"] ?? work.issued ?? work.published)?.["date-parts"]?.[0]?.[0];
  const type =
    work.type === "journal-article"
      ? "JOURNAL_ARTICLE"
      : work.type === "proceedings-article"
        ? "CONFERENCE_PAPER"
        : null;
  const authors = (work.author ?? []).map((author) =>
    (author.name ?? [author.given, author.family].filter(Boolean).join(" ")).trim(),
  );
  if (
    (!type && !chapter) ||
    !/^10\.\d{4,9}\/\S+$/i.test(doi) ||
    doi.length > 255 ||
    !title ||
    title.length > 300 ||
    !venue ||
    venue.length > 300 ||
    !Number.isInteger(year) ||
    year === undefined ||
    year < 1800 ||
    year > 2100 ||
    authors.length < 1 ||
    authors.length > 100 ||
    authors.some((author) => !author || author.length > 180)
  ) {
    return null;
  }
  return {
    doi,
    title,
    venue,
    year,
    type,
    authors,
    volume: bibliographic(work.volume),
    issue: bibliographic(work.issue),
    pages:
      bibliographic(work.page) ??
      bibliographic(work["article-number"] && `Article ${work["article-number"]}`),
  };
}

/** `member` is who asks; lookups are limited per member (see requestWorks). */
export async function crossrefPaper(doi: string, member: string): Promise<CrossrefPaper> {
  const cached = cache.get(doi);
  if (cached && cached.until > Date.now()) return cached.paper;
  const url = new URL(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
  const parsed = z.object({ message: workSchema }).safeParse(await requestWorks(url, member));
  const paper = parsed.success ? publicationFromWork(parsed.data.message) : null;
  if (paper?.doi !== doi) throw new CrossrefError("UNSUPPORTED");
  // Bounded: the oldest lookup is forgotten first.
  if (cache.size >= 2_000) cache.delete(cache.keys().next().value ?? "");
  cache.set(doi, { until: Date.now() + 15 * 60_000, paper });
  if (cache.size > 100) cache.delete(cache.keys().next().value!);
  return paper;
}

export async function searchCrossrefPapers(
  title: string,
  member: string,
): Promise<CrossrefPaper[]> {
  const url = new URL("https://api.crossref.org/works");
  url.searchParams.set("query.bibliographic", title);
  url.searchParams.set("rows", "8");
  url.searchParams.set(
    "select",
    "DOI,type,title,container-title,author,published-print,issued,published,volume,issue,page,article-number",
  );

  const parsed = z
    .object({ message: z.object({ items: z.array(z.unknown()).max(8) }) })
    .safeParse(await requestWorks(url, member));
  if (!parsed.success) throw new CrossrefError("UNSUPPORTED");

  const papers = new Map<string, CrossrefPaper>();
  for (const entry of parsed.data.message.items) {
    const work = workSchema.safeParse(entry);
    const paper = work.success ? publicationFromWork(work.data) : null;
    if (paper && !papers.has(paper.doi)) papers.set(paper.doi, paper);
  }
  return [...papers.values()].slice(0, 5);
}
