import { createServerFn } from "@tanstack/react-start";
import { trackerConfig } from "@/features/analytics/lib/tracker";
import { publicSiteOrigin } from "./sitemap.server";

function origin() {
  try {
    return publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
  } catch {
    return null;
  }
}

export const getPublicOrigin = createServerFn({ method: "GET" }).handler(() => origin());

/** Document-wide settings: the public origin and the optional analytics tracker. */
export const getRootConfig = createServerFn({ method: "GET" }).handler(() => ({
  origin: origin(),
  tracker: trackerConfig(process.env),
}));
