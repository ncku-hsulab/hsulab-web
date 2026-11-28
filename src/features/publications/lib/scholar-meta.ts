import { doiHref } from "./structured-data";

type Author = { name: string; citationName: string };
type Output = {
  type: string;
  title: string;
  originalTitle: string;
  year: number;
  venue: string;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  summary: string | null;
  doi: string | null;
  doiVerified: boolean;
  fullTextUrl: string | null;
  authors: readonly Author[];
};

const chars = (text: string) => Array.from(text);

/**
 * The preview line: the summary when there is one, otherwise the citation itself
 * ("Bo-An Chen, Pin-Hao Shen · CLEF 2026 Working Notes · 2026"), about 160 characters.
 */
export function publicationDescription(output: Output): string {
  const summary = output.summary?.replace(/\s+/g, " ").trim();
  const text =
    summary ||
    [
      output.authors
        .map((author) => author.name.trim())
        .filter(Boolean)
        .join(", "),
      output.venue.trim(),
      String(output.year),
    ]
      .filter(Boolean)
      .join(" · ");
  const all = chars(text);
  return all.length <= 160 ? text : `${all.slice(0, 159).join("")}…`;
}

/** Google Scholar indexes journal and conference papers; research notes and projects are not. */
export const isScholarlyPaper = (type: string) =>
  type === "JOURNAL_ARTICLE" || type === "CONFERENCE_PAPER";

/**
 * "4434–4454" → first and last page; a single page or an article number ("e77868",
 * "Article 462") gives only the first.
 */
function pageRange(pages: string | null) {
  const match = pages
    ?.trim()
    .replace(/^article\s+/i, "")
    .match(/^([A-Za-z]*\d+)(?:\s*[-–—]\s*([A-Za-z]*\d+))?$/);
  return match ? { first: match[1]!, last: match[2] ?? null } : null;
}

/** Only a direct PDF link qualifies as citation_pdf_url. */
function pdfUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /\.pdf$/i.test(url.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Highwire Press tags for Google Scholar's inclusion guidelines. The record stores a year
 * only, so the date is the year; the paper's language is not stored, so citation_language is
 * left out rather than guessed from the page language.
 */
export function scholarMeta(output: Output, canonicalUrl: string | null) {
  if (!isScholarlyPaper(output.type)) return [];
  const range = pageRange(output.pages);
  const doi = output.doiVerified && doiHref(output.doi) ? output.doi!.trim() : null;
  const pdf = pdfUrl(output.fullTextUrl);
  const venue = output.venue.trim();
  const volume = output.volume?.trim();
  const issue = output.issue?.trim();
  return [
    { name: "citation_title", content: output.originalTitle },
    ...output.authors
      .map((author) => author.citationName.trim())
      .filter(Boolean)
      .map((name) => ({ name: "citation_author", content: name })),
    { name: "citation_publication_date", content: String(output.year) },
    ...(venue
      ? [
          {
            name:
              output.type === "JOURNAL_ARTICLE"
                ? "citation_journal_title"
                : "citation_conference_title",
            content: venue,
          },
        ]
      : []),
    ...(volume ? [{ name: "citation_volume", content: volume }] : []),
    ...(issue ? [{ name: "citation_issue", content: issue }] : []),
    ...(range ? [{ name: "citation_firstpage", content: range.first }] : []),
    ...(range?.last ? [{ name: "citation_lastpage", content: range.last }] : []),
    ...(doi ? [{ name: "citation_doi", content: doi }] : []),
    ...(pdf ? [{ name: "citation_pdf_url", content: pdf }] : []),
    ...(canonicalUrl ? [{ name: "citation_abstract_html_url", content: canonicalUrl }] : []),
  ];
}
