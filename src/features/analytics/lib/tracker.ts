/** Umami tracker settings and the paths it must never count. Pure; shared by server and client. */

export type TrackerConfig = {
  /** Script URL: a same-origin path such as `/_hl/s.js`, or an absolute HTTPS (local: HTTP) URL. */
  src: string;
  websiteId: string;
  /** Hostname the tracker accepts; previews on other hosts send nothing. */
  domain: string;
};

/** Name of the window function the tracker calls before each send (`data-before-send`). */
export const beforeSendName = "hsulabAnalyticsFilter";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the tracker settings; any missing or malformed value turns tracking off. */
export function trackerConfig(env: {
  UMAMI_SCRIPT_URL?: string;
  UMAMI_WEBSITE_ID?: string;
  WEBSITE_PUBLIC_ORIGIN?: string;
}): TrackerConfig | null {
  const src = env.UMAMI_SCRIPT_URL?.trim();
  const websiteId = env.UMAMI_WEBSITE_ID?.trim();
  if (!src || !websiteId || !uuid.test(websiteId) || !env.WEBSITE_PUBLIC_ORIGIN) return null;
  let domain: string;
  try {
    domain = new URL(env.WEBSITE_PUBLIC_ORIGIN).hostname;
    if (src.startsWith("/")) {
      if (src.startsWith("//")) return null;
    } else {
      const url = new URL(src);
      const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
    }
  } catch {
    return null;
  }
  return { src, websiteId, domain };
}

// The workspace (drafts and previews included), sign-in and account flows are private.
const untracked = /^\/(?:workspace|login|access|auth|calendar-feed)(?:[/?#]|$)/;

/** True for paths whose views must not reach analytics. Accepts a path or absolute URL. */
export function isUntrackedPath(url: string): boolean {
  let path = url;
  if (!url.startsWith("/")) {
    try {
      path = new URL(url).pathname;
    } catch {
      return true;
    }
  }
  return untracked.test(path);
}

/** The deferred `<script>` for the document head. */
export function trackerScript(config: TrackerConfig) {
  return {
    src: config.src,
    defer: true,
    "data-website-id": config.websiteId,
    "data-domains": config.domain,
    "data-do-not-track": "true",
    // Search terms and fragments stay out of analytics; filter changes are not new views.
    "data-exclude-search": "true",
    "data-exclude-hash": "true",
    "data-before-send": beforeSendName,
  };
}
