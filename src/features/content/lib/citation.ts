import { type SiteLocale } from "@/lib/i18n/locales";
import { apaAuthors, bibtexAuthors, bibtexEntry, citationPublisher, tex } from "@/lib/citation";

/** What a blog or news post needs to be cited. Dates are ISO strings from the server. */
export type CitablePost = {
  id: string;
  title: string;
  locale: SiteLocale;
  authors: { name: string }[];
  publishedAt: string | null;
  url: string;
};

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const authorNames = (post: CitablePost) =>
  post.authors.map((author) => author.name.trim()).filter(Boolean);

/** APA 7 web-page reference, in the Chinese APA style for Chinese posts. */
export function postApa(post: CitablePost) {
  const names = authorNames(post);
  const date = post.publishedAt?.slice(0, 10).split("-").map(Number) ?? null;
  if (post.locale === "zh") {
    const when = date ? `${date[0]}年${date[1]}月${date[2]}日` : "無日期";
    const who = names.length ? names.join("、") : citationPublisher;
    return `${who}（${when}）。${post.title}。${citationPublisher}。${post.url}`;
  }
  const when = date ? `${date[0]}, ${months[date[1]! - 1]} ${date[2]}` : "n.d.";
  const who = names.length ? apaAuthors(names) : citationPublisher;
  return `${who} (${when}). ${post.title}. ${citationPublisher}. ${post.url}`;
}

/** BibLaTeX @online entry; the key comes from the stable post id, not the editable slug. */
export function postBibtex(post: CitablePost) {
  const names = authorNames(post);
  return bibtexEntry("online", `hsulab-${post.id}`, [
    ["author", names.length ? bibtexAuthors(names) : `{${citationPublisher}}`],
    ["title", `{${tex(post.title)}}`],
    ["organization", citationPublisher],
    ["date", post.publishedAt?.slice(0, 10) ?? null],
    ["url", post.url],
    ["langid", post.locale === "en" ? "english" : "chinese"],
  ]);
}
