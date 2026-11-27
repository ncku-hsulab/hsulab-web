import { createServerFn } from "@tanstack/react-start";
import { trackerConfig } from "@/features/analytics/lib/tracker";
import { publicSiteOrigin } from "./sitemap.server";
import { readSiteSeo } from "./site-seo.server";

function origin() {
  try {
    return publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
  } catch {
    return null;
  }
}

export const getPublicOrigin = createServerFn({ method: "GET" }).handler(() => origin());

/**
 * Document-wide settings: the public origin, the optional analytics tracker and the search
 * and share metadata (cached; defaults when the settings cannot be read).
 */
export const getRootConfig = createServerFn({ method: "GET" }).handler(async () => ({
  origin: origin(),
  tracker: trackerConfig(process.env),
  seo: await readSiteSeo(),
}));
