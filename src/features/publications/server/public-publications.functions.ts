import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { publicSiteOrigin } from "@/features/site/server/sitemap.server";
import { findPublicOutput, listHomeOutputs, listShowcasedOutputs } from "./public-output.server";

const localeSchema = z.enum(["zh", "en"]).catch("zh");

export const getHomePublications = createServerFn({ method: "GET" })
  .validator(z.object({ locale: localeSchema }).catch({ locale: "zh" as const }))
  .handler(async ({ data: { locale } }) => {
    try {
      return { state: "ready" as const, items: await listHomeOutputs(locale) };
    } catch {
      console.error("Website homepage publications read failed");
      return { state: "unavailable" as const, items: [] };
    }
  });

/** The lab's selection: published outputs an administrator chose to showcase. */
export const getPublications = createServerFn({ method: "GET" })
  .validator(z.object({ locale: localeSchema }).catch({ locale: "zh" as const }))
  .handler(async ({ data: { locale } }) => {
    try {
      return { state: "ready" as const, items: await listShowcasedOutputs(locale) };
    } catch {
      console.error("Website publications database read failed");
      return { state: "unavailable" as const, items: [] };
    }
  });

/** Any published output, showcased or not; drafts stay unreadable. */
export const getPublication = createServerFn({ method: "GET" })
  .validator(
    z.object({
      // The slug, or an earlier slug or the id (the route redirects those).
      id: z
        .string()
        .min(1)
        .max(128)
        .regex(/^[A-Za-z0-9_-]+$/),
      locale: localeSchema,
    }),
  )
  .handler(async ({ data: { id, locale } }) => {
    try {
      const output = await findPublicOutput(id, locale);
      if (!output) return { state: "not-found" as const };
      let origin: string | null = null;
      try {
        origin = publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
      } catch {
        // Local previews still render without a configured public origin.
      }
      return { state: "ready" as const, output, origin };
    } catch {
      console.error("Website publication database read failed");
      return { state: "unavailable" as const };
    }
  });
