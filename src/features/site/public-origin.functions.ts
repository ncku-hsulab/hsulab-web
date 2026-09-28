import { createServerFn } from "@tanstack/react-start";
import { publicSiteOrigin } from "./sitemap.server";

export const getPublicOrigin = createServerFn({ method: "GET" }).handler(() => {
  try {
    return publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
  } catch {
    return null;
  }
});
