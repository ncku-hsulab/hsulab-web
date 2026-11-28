import { apaAuthors, bibtexAuthors, bibtexEntry, tex } from "@/lib/citation";

/** Journal and conference papers are the only outputs with a standard citation. */
export type CitablePaper = {
  id: string;
  type: "JOURNAL_ARTICLE" | "CONFERENCE_PAPER";
  title: string;
  year: number;
  venue: string;
  authors: { name: string }[];
  /** A verified, well-formed DOI, or null. */
  doi: string | null;
  volume?: string | null;
  issue?: string | null;
  /** Page range as printed, e.g. "4434–4454", or an article number ("Article 462"). */
  pages?: string | null;
  /** Official full text, cited when there is no DOI. */
  fullTextUrl?: string | null;
};

const pageRange = (pages: string | null | undefined) =>
  pages?.trim().replace(/\s*[-–—]+\s*/g, "–") || null;

const clean = (value: string | null | undefined) => value?.trim() || null;

/** "Article 462" → "462": journals without pages number their articles instead. */
export const articleNumber = (pages: string | null | undefined) =>
  pages?.trim().match(/^article\s+(\S+)$/i)?.[1] ?? null;

type Bibliographic = Pick<CitablePaper, "volume" | "issue" | "pages"> & { venue: string };

/** The 出處 line: "Venue, Vol. 65, No. 5, pp. 897–899" (or "…, Article 462"). */
export function paperSource(output: Bibliographic) {
  const pages = pageRange(output.pages);
  const volume = clean(output.volume);
  const issue = clean(output.issue);
  return [
    output.venue.trim(),
    volume && `Vol. ${volume}`,
    issue && `No. ${issue}`,
    pages && (articleNumber(pages) ? pages : `pp. ${pages}`),
  ]
    .filter(Boolean)
    .join(", ");
}

const names = (paper: CitablePaper) =>
  paper.authors.map((author) => author.name.trim()).filter(Boolean);

/** APA 7 journal article or conference paper reference. */
export function paperApa(paper: CitablePaper) {
  const who = apaAuthors(names(paper));
  const venue = paper.venue.trim();
  const pages = pageRange(paper.pages);
  const article = articleNumber(pages);
  const volume = clean(paper.volume);
  const issue = clean(paper.issue);
  // Journals: "Venue, 65(5), 897–899." Proceedings: "In Venue (Vol. 2, pp. 45–50)."
  const located = article ? `Article ${article}` : pages;
  const proceedings = [volume && `Vol. ${volume}`, article ? located : pages && `pp. ${pages}`]
    .filter(Boolean)
    .join(", ");
  const journal = [
    volume ? `${volume}${issue ? `(${issue})` : ""}` : issue && `(${issue})`,
    located,
  ]
    .filter(Boolean)
    .join(", ");
  const source = venue
    ? paper.type === "CONFERENCE_PAPER"
      ? ` In ${venue}${proceedings ? ` (${proceedings})` : ""}.`
      : ` ${venue}${journal ? `, ${journal}` : ""}.`
    : "";
  const link = paper.doi
    ? ` https://doi.org/${paper.doi}`
    : paper.fullTextUrl
      ? ` ${paper.fullTextUrl}`
      : "";
  return `${who ? `${who} ` : ""}(${paper.year}). ${paper.title}.${source}${link}`;
}

export function paperBibtex(paper: CitablePaper) {
  const article = paper.type === "JOURNAL_ARTICLE";
  const volume = clean(paper.volume);
  const issue = clean(paper.issue);
  return bibtexEntry(article ? "article" : "inproceedings", `hsulab-${paper.id}`, [
    ["author", names(paper).length ? bibtexAuthors(names(paper)) : null],
    ["title", `{${tex(paper.title)}}`],
    [article ? "journal" : "booktitle", paper.venue.trim() ? tex(paper.venue.trim()) : null],
    ["year", String(paper.year)],
    ["volume", volume && tex(volume)],
    ["number", issue && tex(issue)],
    ["pages", articleNumber(paper.pages) ?? pageRange(paper.pages)?.replace("–", "--") ?? null],
    ["doi", paper.doi],
    ["url", paper.doi ? null : (paper.fullTextUrl?.replace(/[{}\\]/g, encodeURIComponent) ?? null)],
  ]);
}
