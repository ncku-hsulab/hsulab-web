import type { getPublications } from "@/features/publications/server/public-publications.functions";
import type { SiteLocale } from "@/lib/i18n/locales";

type Output = Awaited<ReturnType<typeof getPublications>>["items"][number];
type Paper = Pick<
  Output,
  "id" | "slug" | "type" | "title" | "year" | "summary" | "authors" | "doi" | "doiVerified"
>;

export function doiHref(doi: string | null): string | null {
  if (!doi) return null;
  const value = doi.trim();
  return /^10\.\d{4,9}\/\S+$/i.test(value) ? `https://doi.org/${encodeURIComponent(value)}` : null;
}

/** Only the published public listing enters here; research/project updates are not articles. */
export function scholarlyArticles(items: readonly Paper[], origin: string, locale: SiteLocale) {
  const papers = items.filter(
    (item) => item.type === "JOURNAL_ARTICLE" || item.type === "CONFERENCE_PAPER",
  );
  if (!papers.length) return null;
  return {
    "@context": "https://schema.org",
    "@graph": papers.map((paper) => {
      // Each output's own page is its stable address, whether or not the lab showcases it.
      const url = `${origin}/${locale}/publications/${encodeURIComponent(paper.slug)}`;
      const doi = paper.doiVerified ? doiHref(paper.doi) : null;
      return {
        "@type": "ScholarlyArticle",
        "@id": url,
        url,
        headline: paper.title,
        // The source records a year, not a day; never invent January 1 or use website publish time.
        datePublished: String(paper.year),
        ...(paper.summary ? { description: paper.summary } : {}),
        ...(paper.authors.length
          ? {
              author: paper.authors.map((author) => ({
                "@type": "Person",
                name: author.name,
                ...(author.memberSlug
                  ? { url: `${origin}/${locale}/members/${encodeURIComponent(author.memberSlug)}` }
                  : {}),
              })),
            }
          : {}),
        ...(doi
          ? {
              sameAs: doi,
              identifier: { "@type": "PropertyValue", propertyID: "DOI", value: paper.doi?.trim() },
            }
          : {}),
      };
    }),
  };
}
