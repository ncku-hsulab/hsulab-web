import { scholarMeta } from "@/features/publications/lib/scholar-meta";

/**
 * Google Scholar's citation tags. Rendered by React, which places <meta> in the document head
 * (also in the first server response), because the router's head() keeps one tag per name and
 * Scholar needs one citation_author per author.
 */
export function ScholarMetaTags({
  output,
  canonicalUrl,
}: {
  output: Parameters<typeof scholarMeta>[0];
  canonicalUrl: string | null;
}) {
  return scholarMeta(output, canonicalUrl).map((tag, index) => (
    // Authors share a name; their order is the key.
    <meta key={`${tag.name}-${index}`} name={tag.name} content={tag.content} />
  ));
}
