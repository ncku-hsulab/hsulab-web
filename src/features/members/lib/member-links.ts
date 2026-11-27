/** A member's public profile address, without the language prefix. */
export const memberPagePath = (slug: string) => `/members/${encodeURIComponent(slug)}`;
