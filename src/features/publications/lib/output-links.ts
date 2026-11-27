/** Address of the output's own page (its slug): readable for every published output. */
export const outputPagePath = (slug: string) => `/publications/${encodeURIComponent(slug)}`;

/** Its place in the lab's selection, for showcased outputs. */
export const outputAnchorPath = (id: string) =>
  `/publications#publication-${encodeURIComponent(id)}`;

/** Where a link from elsewhere (home, search, articles) should lead. */
export const outputHref = (output: { id: string; slug: string; showcased: boolean }) =>
  output.showcased ? outputAnchorPath(output.id) : outputPagePath(output.slug);
