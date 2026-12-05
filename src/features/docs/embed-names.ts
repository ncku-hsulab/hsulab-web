/**
 * The diagrams a topic may place with `::name`. The website has none yet; a topic naming one
 * fails the checks until it is added here and to the registry the docs page hands in.
 */
export const EMBED_NAMES = [] as const satisfies readonly string[];
export type EmbedName = (typeof EMBED_NAMES)[number];
