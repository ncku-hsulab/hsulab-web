/**
 * Whether a state-changing form request came from this site. The site sends
 * `Referrer-Policy: no-referrer`, so browsers submit its own forms with `Origin: null`; Fetch
 * Metadata (`Sec-Fetch-Site`) still identifies them as same-origin.
 */
export function sameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin && origin !== "null") return origin === new URL(request.url).origin;
  return request.headers.get("sec-fetch-site") === "same-origin";
}
