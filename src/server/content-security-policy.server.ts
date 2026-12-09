/**
 * The Content-Security-Policy for HTML pages. Scripts run only with the request's nonce (or from
 * this origin, and the analytics script's origin when it is configured). The sources below are
 * the ones the site really uses; a new external resource needs a new entry here.
 */

/** Origin of an absolute analytics script URL. Same-origin paths (`/_hl/s.js`) need nothing. */
export function trackerOrigin(src: string | undefined): string | null {
  const value = src?.trim();
  if (!value || value.startsWith("/")) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy(
  nonce: string,
  env: { UMAMI_SCRIPT_URL?: string } = process.env,
) {
  const tracker = trackerOrigin(env.UMAMI_SCRIPT_URL);
  const origins = (...sources: string[]) => [...sources, ...(tracker ? [tracker] : [])].join(" ");
  return [
    "default-src 'self'",
    // Inline scripts from the framework carry the nonce; no 'unsafe-inline' for scripts.
    `script-src ${origins("'self'", `'nonce-${nonce}'`)}`,
    // React sets style attributes, so inline styles stay allowed; scripts are what matter here.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    `connect-src ${origins("'self'")}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
}
