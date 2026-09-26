import { z } from "zod";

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
  published: z.object({ "date-parts": z.array(z.array(z.number())) }).optional(),
});

export type CrossrefPaper = {
  doi: string;
  title: string;
  venue: string;
  year: number;
  type: "JOURNAL_ARTICLE" | "CONFERENCE_PAPER";
  authors: string[];
};

export class CrossrefError extends Error {
  constructor(public readonly code: "NOT_FOUND" | "RATE_LIMIT" | "UNSUPPORTED" | "UNAVAILABLE") {
    super(code);
  }
}

const cache = new Map<string, { until: number; paper: CrossrefPaper }>();
let activeLookup = false;
let nextLookupAt = 0;

export async function crossrefPaper(doi: string): Promise<CrossrefPaper> {
  const cached = cache.get(doi);
  if (cached && cached.until > Date.now()) return cached.paper;
  if (activeLookup || Date.now() < nextLookupAt) throw new CrossrefError("RATE_LIMIT");
  activeLookup = true;
  // ponytail: per-process cap; use a shared limiter before running multiple website instances.
  nextLookupAt = Date.now() + 2_000;
  try {
    const url = new URL(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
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
    const payload: unknown = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
    const parsed = z.object({ message: workSchema }).safeParse(payload);
    if (!parsed.success) throw new CrossrefError("UNSUPPORTED");
    const work = parsed.data.message;
    const title = work.title[0]?.trim() ?? "";
    const venue = work["container-title"]?.[0]?.trim() ?? "";
    const year = work.issued?.["date-parts"]?.[0]?.[0] ?? work.published?.["date-parts"]?.[0]?.[0];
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
      work.DOI.toLowerCase() !== doi ||
      !type ||
      !title ||
      title.length > 300 ||
      !venue ||
      venue.length > 300 ||
      !year ||
      year < 1800 ||
      year > 2100 ||
      authors.length < 1 ||
      authors.length > 100 ||
      authors.some((author) => !author || author.length > 180)
    )
      throw new CrossrefError("UNSUPPORTED");
    const paper: CrossrefPaper = { doi, title, venue, year, type, authors };
    cache.set(doi, { until: Date.now() + 15 * 60_000, paper });
    if (cache.size > 100) cache.delete(cache.keys().next().value!);
    return paper;
  } catch (error) {
    if (error instanceof CrossrefError) throw error;
    throw new CrossrefError("UNAVAILABLE");
  } finally {
    activeLookup = false;
  }
}
