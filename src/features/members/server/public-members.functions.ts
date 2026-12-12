import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { publicSiteOrigin } from "@/features/site/server/sitemap.server";
import { sanitizeRichHtml } from "@/features/rich-text/server/rich-content.server";
import { preferLocale } from "@/features/content/lib/post-locale";
import { memberPosts } from "./member-admin.functions";
import { resolvePublicSlug } from "@/server/public-slugs.server";
import { photoKinds } from "./media.server";
import { ContentStatus } from "@/generated/prisma/enums.js";
import {
  publicOutput,
  publicOutputSelect,
} from "@/features/publications/server/public-output.server";

/** A member's public address: the slug, or an earlier one or the id (redirected). */
const memberIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

type Locale = "zh" | "en";
const pick = (locale: Locale, zh: string, en: string | null | undefined) =>
  locale === "en" && en ? en : zh;
const pickOptional = (locale: Locale, zh: string | null, en: string | null) =>
  locale === "en" && en ? en : zh;

/** Research interests as short tags ("視覺定位、深度學習" → two tags). */
export function interestTags(text: string | null): string[] {
  if (!text) return [];
  return text
    .split(/[,，、;；\n]+/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0 && tag.length <= 40);
}

/** Public photo address; only set for photos that exist (the media route checks visibility). */
export function memberPhotoUrl(
  memberId: string,
  kind: "avatar" | "portrait",
  updatedAt: Date | null,
) {
  return updatedAt ? `/media/members/${encodeURIComponent(memberId)}/${kind}` : null;
}

/**
 * The public directory: featured people (expanded, with their summary and contact) first,
 * then each group in the order admins set, then anyone not yet placed in a group.
 */
export const readMemberDirectoryPage = createServerOnlyFn(async (locale: Locale) => {
  const db = websiteDb();
  const [rows, groups, credits] = await Promise.all([
    db.member.findMany({
      where: { isListed: true },
      orderBy: [{ groupPosition: "asc" }, { displayName: "asc" }],
      select: {
        id: true,
        slug: true,
        displayName: true,
        displayNameEn: true,
        title: true,
        titleEn: true,
        bio: true,
        bioEn: true,
        researchInterests: true,
        researchInterestsEn: true,
        publicEmail: true,
        office: true,
        officeEn: true,
        websiteUrl: true,
        avatarUpdatedAt: true,
        portraitUpdatedAt: true,
        featured: true,
        featuredPosition: true,
        groupId: true,
      },
    }),
    db.memberGroup.findMany({ orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    // One record per listed member, irrespective of how many publications they have.
    db.$queryRaw<
      { memberId: string; count: number; title: string; titleEn: string | null; year: number }[]
    >`
      SELECT DISTINCT ON (a."memberId") a."memberId",
        (COUNT(*) OVER (PARTITION BY a."memberId"))::int AS count,
        p.title, p."titleEn", p.year
      FROM "PublicationAuthor" a
      JOIN "Publication" p ON p.id = a."publicationId"
      JOIN "Member" m ON m.id = a."memberId"
      WHERE m."isListed" AND p.status = 'PUBLISHED'
      ORDER BY a."memberId", p.year DESC, p.title ASC, p.id ASC
    `,
  ]);
  const worksOf = new Map(
    credits.map((row) => [
      row.memberId,
      {
        count: row.count,
        latest: { title: pick(locale, row.title, row.titleEn), year: row.year },
      },
    ]),
  );
  const interestsOf = (row: (typeof rows)[number]) =>
    pickOptional(locale, row.researchInterests, row.researchInterestsEn);
  // The directory shows a little about everyone; the profile page has the rest.
  const card = (row: (typeof rows)[number]) => {
    const displayName = pick(locale, row.displayName, row.displayNameEn);
    // Chinese pages pair the name with its English form; English pages stay English only.
    const other = locale === "zh" ? row.displayNameEn : null;
    const works = worksOf.get(row.id);
    return {
      id: row.id,
      slug: row.slug,
      avatarUrl: memberPhotoUrl(row.id, "avatar", row.avatarUpdatedAt),
      portraitUrl: memberPhotoUrl(row.id, "portrait", row.portraitUpdatedAt),
      displayName,
      // The name in the other language, when it differs.
      altName: other && other !== displayName ? other : null,
      title: pickOptional(locale, row.title, row.titleEn),
      interests: interestTags(interestsOf(row)).slice(0, 2),
      // Published outputs crediting this member, and the newest one, for the roster line.
      outputCount: works?.count ?? 0,
      latestOutput: works?.latest ?? null,
    };
  };
  const placed = rows.filter((row) => !row.featured);
  return {
    state: "ready" as const,
    featured: rows
      .filter((row) => row.featured)
      .sort((a, b) => a.featuredPosition - b.featuredPosition)
      .map((row) => ({
        ...card(row),
        bio: pickOptional(locale, row.bio, row.bioEn),
        interests: interestTags(interestsOf(row)).slice(0, 4),
        publicEmail: row.publicEmail,
        office: pickOptional(locale, row.office, row.officeEn),
        websiteUrl: row.websiteUrl,
      })),
    groups: [
      ...groups.map((group) => ({
        id: group.id,
        name: pick(locale, group.name, group.nameEn),
        // The other language's name, shown as a display line beside the heading.
        altName: locale === "zh" ? group.nameEn || null : null,
        items: placed.filter((row) => row.groupId === group.id).map(card),
      })),
      // Not yet placed: shown last, under the page's own heading.
      {
        id: null,
        name: null,
        altName: null,
        items: placed.filter((row) => !row.groupId).map(card),
      },
    ].filter((group) => group.items.length > 0),
  };
});

export const getMembers = createServerFn({ method: "GET" })
  .validator(z.object({ locale: z.enum(["zh", "en"]).catch("zh") }).catch({ locale: "zh" }))
  .handler(async ({ data: { locale } }) => {
    try {
      return await readMemberDirectoryPage(locale);
    } catch {
      console.error("Website members database read failed");
      return { state: "unavailable" as const, featured: [], groups: [] };
    }
  });

/** A listed member by public address: slug, an earlier slug or the id (those two redirect). */
export const readPublicMember = createServerOnlyFn(
  async (address: string, locale: Locale = "zh") => {
    memberIdSchema.parse(address);
    const db = websiteDb();
    const found = await resolvePublicSlug(db, "member", address);
    if (!found) return null;
    const id = found.id;
    const member = await db.member.findFirst({
      where: { id, isListed: true },
      select: {
        id: true,
        slug: true,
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
    // Every published output this member is credited on, showcased or not: the profile is
    // the complete record, the outputs page the lab's selection.
    const [blogRows, publications] = await Promise.all([
      memberPosts(id),
      websiteDb()
        .publication.findMany({
          where: { status: ContentStatus.PUBLISHED, authors: { some: { memberId: id } } },
          orderBy: [{ year: "desc" }, { title: "asc" }],
          take: 500,
          select: publicOutputSelect,
        })
        .then((rows) => rows.map((row) => publicOutput(locale, row))),
    ]);
    let origin: string | null = null;
    try {
      origin = publicSiteOrigin(process.env.WEBSITE_PUBLIC_ORIGIN);
    } catch {
      // Local previews still render without a configured public origin.
    }
    const canonicalUrl = origin ? `${origin}/${locale}/members/${member.slug}` : null;
    const displayName = pick(locale, member.displayName, member.displayNameEn);
    const otherName = locale === "zh" ? member.displayNameEn : null;
    const englishBio = locale === "en" && Boolean(member.bioHtmlEn || member.bioEn);
    const bioHtml = englishBio ? member.bioHtmlEn : member.bioHtml;
    const bio = englishBio ? member.bioEn : member.bio;
    const cleanBio = bioHtml ? sanitizeRichHtml(bioHtml, { images: "published" }) : null;
    // Link previews show the portrait, else the square avatar; both are stored at fixed sizes.
    const photo = member.portraitUpdatedAt
      ? ({ kind: "portrait", updatedAt: member.portraitUpdatedAt } as const)
      : member.avatarUpdatedAt
        ? ({ kind: "avatar", updatedAt: member.avatarUpdatedAt } as const)
        : null;
    const photoPath = photo ? memberPhotoUrl(member.id, photo.kind, photo.updatedAt) : null;
    return {
      id: member.id,
      slug: member.slug,
      /** The address used was an earlier slug or the id: the route redirects to `slug`. */
      redirect: found.redirect,
      displayName,
      // The name in the other language, when it differs.
      altName: otherName && otherName !== displayName ? otherName : null,
      title: pickOptional(locale, member.title, member.titleEn),
      bio,
      bioHtml: cleanBio?.html ?? null,
      // Plain biography for descriptions, from the rich version when there is no plain one.
      bioText: bio || cleanBio?.text || null,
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
      posts: preferLocale(blogRows, locale),
      canonicalUrl,
      shareImage:
        photo && photoPath && origin
          ? { url: `${origin}${photoPath}`, ...photoKinds[photo.kind], alt: displayName }
          : null,
    };
  },
);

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
