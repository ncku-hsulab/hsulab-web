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
};

const names = (paper: CitablePaper) =>
  paper.authors.map((author) => author.name.trim()).filter(Boolean);

/** APA 7 journal article or conference paper reference. */
export function paperApa(paper: CitablePaper) {
  const who = apaAuthors(names(paper));
  const venue = paper.venue.trim();
  const source = venue ? (paper.type === "CONFERENCE_PAPER" ? ` In ${venue}.` : ` ${venue}.`) : "";
  const doi = paper.doi ? ` https://doi.org/${paper.doi}` : "";
  return `${who ? `${who} ` : ""}(${paper.year}). ${paper.title}.${source}${doi}`;
}

export function paperBibtex(paper: CitablePaper) {
  const article = paper.type === "JOURNAL_ARTICLE";
  return bibtexEntry(article ? "article" : "inproceedings", `hsulab-${paper.id}`, [
    ["author", names(paper).length ? bibtexAuthors(names(paper)) : null],
    ["title", `{${tex(paper.title)}}`],
    [article ? "journal" : "booktitle", paper.venue.trim() ? tex(paper.venue.trim()) : null],
    ["year", String(paper.year)],
    ["doi", paper.doi],
  ]);
}
