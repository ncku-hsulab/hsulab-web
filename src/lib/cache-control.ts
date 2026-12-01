/**
 * Cache policies for HTML and server-function responses.
 *
 * - `publicPage`: published, public content whose HTML is the same for every visitor (anything
 *   per viewer, such as edit pencils, is asked for after hydration). Browsers and shared
 *   caches keep it a minute and may serve it a little longer while fetching a fresh copy, so
 *   an unpublished post disappears within minutes.
 * - `privatePage`: drafts, previews, members-only pages, errors and anything permissioned.
 */
export const cacheControl = {
  publicPage: "public, max-age=60, stale-while-revalidate=300",
  privatePage: "private, no-store",
} as const;
