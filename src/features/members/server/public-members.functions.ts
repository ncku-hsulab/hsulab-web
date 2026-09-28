import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { publicSiteOrigin } from "@/features/site/server/sitemap.server";
import { sanitizeRichHtml } from "@/features/rich-text/server/rich-content.server";
import { memberWorks } from "./member-admin.functions";

const memberIdSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

type Locale = "zh" | "en";
const pick = (locale: Locale, zh: string, en: string | null | undefined) =>
  locale === "en" && en ? en : zh;
const pickOptional = (locale: Locale, zh: string | null, en: string | null) =>
  locale === "en" && en ? en : zh;

/** Public photo address; only set for photos that exist (the media route checks visibility). */
export function memberPhotoUrl(
  memberId: string,
  kind: "avatar" | "portrait",
  updatedAt: Date | null,
) {
  return updatedAt ? `/media/members/${encodeURIComponent(memberId)}/${kind}` : null;
}

export const getMembers = createServerFn({ method: "GET" })
  .validator(z.object({ locale: z.enum(["zh", "en"]).catch("zh") }).catch({ locale: "zh" }))
  .handler(async ({ data: { locale } }) => {
    try {
      const rows = await websiteDb().member.findMany({
        where: { isListed: true },
        orderBy: { displayName: "asc" },
        select: {
          id: true,
          displayName: true,
          displayNameEn: true,
          title: true,
          titleEn: true,
          bio: true,
          bioEn: true,
          avatarUpdatedAt: true,
        },
      });
      return {
        state: "ready" as const,
        items: rows.map((row) => ({
          id: row.id,
          avatarUrl: memberPhotoUrl(row.id, "avatar", row.avatarUpdatedAt),
          displayName: pick(locale, row.displayName, row.displayNameEn),
          title: pickOptional(locale, row.title, row.titleEn),
          bio: pickOptional(locale, row.bio, row.bioEn),
        })),
      };
    } catch {
      console.error("Website members database read failed");
      return { state: "unavailable" as const, items: [] };
    }
  });

export const readPublicMember = createServerOnlyFn(async (id: string, locale: Locale = "zh") => {
  memberIdSchema.parse(id);
  const db = websiteDb();
  const member = await db.member.findFirst({
    where: { id, isListed: true },
    select: {
      id: true,
      displayName: true,
      displayNameEn: true,
      title: true,
      titleEn: true,
      bio: true,
      bioEn: true,
      bioHtml: true,
      bioHtmlEn: true,
      publicEmail: true,
      secondaryEmail: true,
      websiteUrl: true,
      researchInterests: true,
      researchInterestsEn: true,
      office: true,
      officeEn: true,
      avatarUpdatedAt: true,
      portraitUpdatedAt: true,
    },
  });
  if (!member) return null;
  const { publications, posts } = await memberWorks(id, locale);
  let canonicalUrl: string | null = null;
  try {
    canonicalUrl = `${publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN)}/${locale}/members/${encodeURIComponent(id)}`;
  } catch {
    // Local previews still render without a configured public origin.
  }
  const englishBio = locale === "en" && Boolean(member.bioHtmlEn || member.bioEn);
  const bioHtml = englishBio ? member.bioHtmlEn : member.bioHtml;
  return {
    id: member.id,
    displayName: pick(locale, member.displayName, member.displayNameEn),
    title: pickOptional(locale, member.title, member.titleEn),
    bio: englishBio ? member.bioEn : member.bio,
    bioHtml: bioHtml ? sanitizeRichHtml(bioHtml).html : null,
    // Language the biography is actually written in, for `lang` and a fallback note.
    bioLocale: (englishBio ? "en" : "zh") as Locale,
    publicEmail: member.publicEmail,
    secondaryEmail: member.secondaryEmail,
    websiteUrl: member.websiteUrl,
    researchInterests: pickOptional(locale, member.researchInterests, member.researchInterestsEn),
    office: pickOptional(locale, member.office, member.officeEn),
    avatarUrl: memberPhotoUrl(member.id, "avatar", member.avatarUpdatedAt),
    portraitUrl: memberPhotoUrl(member.id, "portrait", member.portraitUpdatedAt),
    publications,
    posts,
    canonicalUrl,
  };
});

export const getPublicMember = createServerFn({ method: "GET" })
  .validator(z.object({ id: memberIdSchema, locale: z.enum(["zh", "en"]).catch("zh") }))
  .handler(async ({ data }) => {
    try {
      const member = await readPublicMember(data.id, data.locale);
      return member ? { state: "ready" as const, member } : { state: "not-found" as const };
    } catch {
      console.error("Website public member database read failed");
      return { state: "unavailable" as const };
    }
  });
