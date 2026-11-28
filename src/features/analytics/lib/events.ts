/**
 * Custom Umami events on the public site: their names and properties, the click classifier
 * the delegated link listener uses, and a `track()` that does nothing without the tracker.
 * Search terms, e-mail addresses and query strings never become event data.
 */

export type OpenType = "publication" | "member" | "news" | "blog" | "series" | "page";

/** Every event and its properties; `page` (the current path) is added by `track()`. */
export type AnalyticsEvents = {
  /** A link to another site (DOI, GitHub, a publisher page): its host, and host + path. */
  outbound: { host: string; link: string };
  /** A file: a PDF, slides, a citation file, a brand asset. */
  download: { file: string; type: string };
  contact: { method: "email" | "phone" };
  /** A publication, member or post opened from a list, card or link. */
  open: { type: OpenType; target: string };
  booking: { target: string };
  language: { to: "zh" | "en" };
  /** Results only in buckets; the query itself is never sent. */
  search: { scope: string; results: SearchBucket };
  share: { method: "link" | "apa" | "bibtex" };
  /** Read depth on an article or publication, once per threshold per page view. */
  read: { depth: ReadDepth; type: "post" | "publication" };
};

export type AnalyticsEvent = keyof AnalyticsEvents;
export type SearchBucket = "0" | "1-9" | "10+";
export const readDepths = [25, 50, 75, 100] as const;
export type ReadDepth = (typeof readDepths)[number];

type EventData = Record<string, string | number>;

declare global {
  interface Window {
    umami?: {
      track: (name: string, data?: EventData) => Promise<void>;
      identify: (id: string, data?: EventData) => Promise<void>;
    };
  }
}

const maxValue = 200;
const clip = (value: string) => (value.length > maxValue ? value.slice(0, maxValue) : value);

/** Sends one event with the current path; a no-op when the tracker is absent or blocked. */
export function track<N extends AnalyticsEvent>(name: N, data: AnalyticsEvents[N]): void {
  send(name, data);
}

/** Sends what `classifyLink` found. */
export function trackLink(link: ClassifiedLink): void {
  send(link.name, link.data);
}

function send(name: AnalyticsEvent, data: Record<string, string | number>) {
  if (typeof window === "undefined" || typeof window.umami?.track !== "function") return;
  const payload: EventData = { page: clip(location.pathname) };
  for (const [key, value] of Object.entries(data))
    payload[key] = typeof value === "string" ? clip(value) : value;
  void window.umami.track(name, payload).catch(() => undefined);
}

export function searchBucket(count: number): SearchBucket {
  return count <= 0 ? "0" : count < 10 ? "1-9" : "10+";
}

const fileExtension =
  /\.(pdf|zip|gz|tgz|tar|bib|ris|enw|csv|tsv|xlsx?|docx?|pptx?|key|odp|ods|odt|mp4|mov|webm|mp3|wav|svg|png|jpe?g|webp|ipynb)$/i;

const detailPage =
  /^\/(?:zh|en)\/(?:(publications)|(members)|(news)|(blogs\/series)|(blogs)|(pages))\/[^/]+\/?$/;
const openTypes: OpenType[] = ["publication", "member", "news", "series", "blog", "page"];

export type ClassifiedLink = {
  [N in AnalyticsEvent]: { name: N; data: AnalyticsEvents[N] };
}[AnalyticsEvent];

/**
 * What a click on a link means for analytics, or null for ordinary navigation. `href` is the
 * anchor's resolved address; query strings and fragments are dropped from every value.
 */
export function classifyLink(
  href: string,
  page: string,
  options: { download?: boolean } = {},
): ClassifiedLink | null {
  let url: URL;
  let current: URL;
  try {
    current = new URL(page);
    url = new URL(href, current);
  } catch {
    return null;
  }
  if (url.protocol === "mailto:") return { name: "contact", data: { method: "email" } };
  if (url.protocol === "tel:") return { name: "contact", data: { method: "phone" } };
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const sameSite = url.origin === current.origin;
  const extension = fileExtension.exec(url.pathname)?.[1]?.toLowerCase();
  if (options.download || extension)
    return {
      name: "download",
      data: {
        file: clip(sameSite ? url.pathname : `${url.hostname}${url.pathname}`),
        type: extension ?? "file",
      },
    };
  if (!sameSite)
    return {
      name: "outbound",
      data: { host: url.hostname, link: clip(`${url.hostname}${url.pathname.replace(/\/$/, "")}`) },
    };
  if (url.pathname === current.pathname) return null;
  if (/^\/workspace\/(?:calendar|book)/.test(url.pathname))
    return { name: "booking", data: { target: clip(url.pathname) } };
  const match = detailPage.exec(url.pathname);
  // `/blogs/series` itself is the series index, not a post.
  if (match && !/\/blogs\/series\/?$/.test(url.pathname)) {
    const index = match.slice(1).findIndex(Boolean);
    return { name: "open", data: { type: openTypes[index]!, target: clip(url.pathname) } };
  }
  return null;
}
