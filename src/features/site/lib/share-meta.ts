/**
 * Open Graph and X (Twitter) tags for link previews. The root route emits the site name and
 * the default image; a page that has its own picture passes it here, and because TanStack
 * Router keeps only the deepest route's tag per `name`/`property`, every image tag the root
 * set is replaced together (never a portrait paired with the default image's size).
 */
export const SITE_NAME = "HsuLab";

/** The branded fallback picture in public/ (deploy/generate-og-image.ts draws it). */
export const DEFAULT_SHARE_IMAGE = { path: "/og/default.png", width: 1200, height: 630 } as const;
const DEFAULT_SHARE_ALT = "HsuLab — Health, Sports, and Uplift Lab";

export type ShareImage = { url: string; width: number; height: number; alt: string };
type Meta = { name: string; content: string } | { property: string; content: string };

/** An absolute URL for a path on this site (`/media/...`); any other address is refused. */
export function absoluteSiteUrl(origin: string, path: string | null | undefined): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  const url = new URL(path, `${origin}/`);
  return url.origin === origin ? url.href : null;
}

/** The site-wide image: the built-in one, or the upload that replaces it (site settings). */
export function defaultShareImage(
  origin: string,
  image: { path: string; width: number; height: number } = DEFAULT_SHARE_IMAGE,
): ShareImage {
  return {
    url: `${origin}${image.path}`,
    width: image.width,
    height: image.height,
    alt: DEFAULT_SHARE_ALT,
  };
}

/** The image tags alone; the root uses this for the site-wide default. */
export function shareImageMeta(image: ShareImage, card: "summary" | "summary_large_image") {
  return [
    { property: "og:image", content: image.url },
    { property: "og:image:width", content: String(image.width) },
    { property: "og:image:height", content: String(image.height) },
    { property: "og:image:alt", content: image.alt },
    { name: "twitter:card", content: card },
    { name: "twitter:image", content: image.url },
    { name: "twitter:image:alt", content: image.alt },
  ] satisfies Meta[];
}

/**
 * Title, description and type for previews, plus an image when the page has its own.
 * Pages without one keep the root's default image.
 */
export function shareMeta(input: {
  title: string;
  description: string;
  type?: "website" | "article" | "profile";
  image?: ShareImage | null;
  /** A portrait reads better as a small square card than cropped to a wide banner. */
  card?: "summary" | "summary_large_image";
}): Meta[] {
  return [
    { property: "og:title", content: input.title },
    { property: "og:description", content: input.description },
    { property: "og:type", content: input.type ?? "website" },
    { name: "twitter:title", content: input.title },
    { name: "twitter:description", content: input.description },
    ...(input.image ? shareImageMeta(input.image, input.card ?? "summary_large_image") : []),
  ];
}
