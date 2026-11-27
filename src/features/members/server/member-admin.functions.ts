import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { newId } from "@/server/ids.server";
import { changeSlug, freeSlug } from "@/server/public-slugs.server";
import { memberSlugBase } from "@/lib/public-slug";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { hasLevel } from "@/features/auth/lib/website-level";
import {
  admin,
  failure,
  idSchema,
  linkedMember,
  MemberError,
  noStore,
  validated,
  type Identity,
} from "./member-guard.server";
import { sanitizeRichHtml } from "@/features/rich-text/server/rich-content.server";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : value || null));

const contactFields = {
  bioHtml: z.string().max(80_000).nullable().optional(),
  publicEmail: z.string().trim().email().max(254).nullable().optional(),
  secondaryEmail: z.string().trim().email().max(254).nullable().optional(),
  websiteUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          /^https?:$/.test(url.protocol) &&
          !url.username &&
          !url.password &&
          !Array.from(value).some(
            (character) => character.charCodeAt(0) <= 32 || character === "\\",
          )
        );
      } catch {
        return false;
      }
    })
    .nullable()
    .optional(),
  researchInterests: z.string().trim().max(2000).nullable().optional(),
  office: z.string().trim().max(200).nullable().optional(),
  // English versions; empty means "show the Chinese value".
  displayNameEn: optionalText(180),
  titleEn: optionalText(160),
  bioHtmlEn: z.string().max(80_000).nullable().optional(),
  researchInterestsEn: optionalText(2000),
  officeEn: optionalText(200),
};

const profileSelect = {
  id: true,
  slug: true,
  displayName: true,
  title: true,
  bio: true,
  bioHtml: true,
  publicEmail: true,
  secondaryEmail: true,
  websiteUrl: true,
  researchInterests: true,
  office: true,
  displayNameEn: true,
  titleEn: true,
  bioHtmlEn: true,
  researchInterestsEn: true,
  officeEn: true,
  avatarUpdatedAt: true,
  portraitUpdatedAt: true,
  isListed: true,
  version: true,
} as const;

// Omitted HTML leaves the stored biography unchanged.
export const normalizeMemberProfile = createServerOnlyFn((input: unknown) => {
  const change = validated(
    z.object({
      displayName: fields.displayName,
      title: fields.title,
      bio: fields.bio,
      ...contactFields,
    }),
    input,
  );
  const { bioHtml, bioHtmlEn, ...rest } = change;
  return {
    ...rest,
    ...(bioHtml === undefined ? {} : richBio(bioHtml, "bioHtml", "bio")),
    ...(bioHtmlEn === undefined ? {} : richBio(bioHtmlEn, "bioHtmlEn", "bioEn")),
  };
});

/** Sanitised biography HTML plus its plain-text copy for search and summaries. */
function richBio<H extends string, T extends string>(html: string | null, htmlKey: H, textKey: T) {
  const empty = { [htmlKey]: null, [textKey]: null } as Record<H | T, string | null>;
  if (html === null || !html.trim()) return empty;
  try {
    // The marker lets the shared sanitizer validate an empty editor document too.
    const marker = "member-profile";
    const prefix = `<p>${marker}</p>`;
    const content = sanitizeRichHtml(prefix + html);
    const text = content.text.slice(marker.length).trim();
    return {
      [htmlKey]: text ? content.html.slice(prefix.length) : null,
      [textKey]: text.slice(0, 4000) || null,
    } as Record<H | T, string | null>;
  } catch {
    throw new MemberError("INVALID");
  }
}

export const memberWorks = createServerOnlyFn(async (memberId: string, locale?: "zh" | "en") => {
  const db = websiteDb();
  const [publications, posts] = await Promise.all([
    db.publication.findMany({
      where: { status: "PUBLISHED", authors: { some: { memberId } } },
      orderBy: [{ year: "desc" }, { id: "desc" }],
      take: 30,
      select: { id: true, title: true, titleEn: true, year: true, venue: true },
    }),
    db.post.findMany({
      where: { kind: "BLOG", status: "PUBLISHED", authors: { some: { memberId } } },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: 30,
      select: { id: true, slug: true, title: true, locale: true, publishedAt: true },
    }),
  ]);
  const wanted = locale === "en" ? "EN" : "ZH";
  return {
    publications: publications.map(({ titleEn, ...publication }) => ({
      ...publication,
      title: locale === "en" && titleEn ? titleEn : publication.title,
    })),
    // One entry per story, in the requested language when that version exists.
    posts: locale
      ? [
          ...new Map(
            [...posts]
              .sort((a, b) => Number(a.locale === wanted) - Number(b.locale === wanted))
              .map((post) => [post.slug, post]),
          ).values(),
        ]
      : posts,
  };
});

const fields = {
  displayName: z.string().trim().min(1).max(180),
  title: z.string().trim().max(160).nullable(),
  bio: z.string().trim().max(4_000).nullable(),
  isListed: z.boolean(),
  ...contactFields,
};
const changeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), ...fields }),
  z.strictObject({
    action: z.literal("update"),
    id: idSchema,
    version: z.number().int().min(1),
    ...fields,
    /** The public address; checked by changeSlug (shape, reserved, unique). */
    slug: z.string().trim().toLowerCase().max(80).optional(),
  }),
]);
const ownChangeSchema = z.strictObject({
  version: z.number().int().min(1),
  displayName: fields.displayName,
  title: fields.title,
  bio: fields.bio,
  ...contactFields,
});
const listSchema = z.strictObject({
  query: z.string().trim().max(100).default(""),
  visibility: z.enum(["all", "listed", "hidden"]).default("all"),
  cursor: z.strictObject({ id: idSchema, updatedAt: z.iso.datetime() }).nullable().default(null),
});

export const listAdminMembers = createServerOnlyFn(
  async (identity: Identity, input: unknown = {}) => {
    admin(identity);
    const { query, visibility, cursor } = validated(listSchema, input);
    const rows = await websiteDb().member.findMany({
      where: {
        ...(visibility === "all" ? {} : { isListed: visibility === "listed" }),
        ...(query
          ? {
              OR: [
                { displayName: { contains: query, mode: "insensitive" as const } },
                { title: { contains: query, mode: "insensitive" as const } },
              ],
            }
          : {}),
        ...(cursor
          ? {
              AND: [
                {
                  OR: [
                    { updatedAt: { lt: new Date(cursor.updatedAt) } },
                    { updatedAt: new Date(cursor.updatedAt), id: { lt: cursor.id } },
                  ],
                },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 26,
      select: {
        id: true,
        displayName: true,
        title: true,
        isListed: true,
        version: true,
        updatedAt: true,
        avatarUpdatedAt: true,
        centralSubject: true,
      },
    });
    const page = rows.slice(0, 25);
    const [created, sameNames] = await Promise.all([
      // A profile login created that no administrator has bound since.
      websiteDb().contentAudit.findMany({
        where: {
          kind: "member",
          contentId: { in: page.filter((row) => row.centralSubject).map((row) => row.id) },
          action: { in: ["auto-create", "link", "merge-account"] },
        },
        orderBy: { createdAt: "desc" },
        distinct: ["contentId"],
        select: { contentId: true, action: true },
      }),
      websiteDb().member.groupBy({
        by: ["displayName"],
        where: { displayName: { in: [...new Set(page.map((row) => row.displayName))] } },
        _count: { _all: true },
      }),
    ]);
    const atLogin = new Set(
      created.filter((entry) => entry.action === "auto-create").map((entry) => entry.contentId),
    );
    const duplicated = new Set(
      sameNames.filter((group) => group._count._all > 1).map((group) => group.displayName),
    );
    const items = page.map(({ centralSubject, avatarUpdatedAt, ...row }) => ({
      ...row,
      updatedAt: row.updatedAt.toISOString(),
      avatarUpdatedAt: avatarUpdatedAt?.toISOString() ?? null,
      accountLinked: Boolean(centralSubject),
      createdAtLogin: Boolean(centralSubject) && atLogin.has(row.id),
      sameName: duplicated.has(row.displayName),
    }));
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > 25 && last ? { id: last.id, updatedAt: last.updatedAt } : null,
    };
  },
);

export const readAdminMember = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  admin(identity);
  const { id } = validated(z.strictObject({ id: idSchema }), input);
  const db = websiteDb();
  const member = await db.member.findUnique({
    where: { id },
    select: {
      ...profileSelect,
      id: true,
      slug: true,
      displayName: true,
      title: true,
      bio: true,
      isListed: true,
      version: true,
      centralIssuer: true,
      centralSubject: true,
    },
  });
  if (!member) return null;
  const events = await db.contentAudit.findMany({
    where: { kind: "member", contentId: id },
    orderBy: { version: "desc" },
    take: 20,
    select: { action: true, version: true, createdAt: true },
  });
  return {
    id: member.id,
    slug: member.slug,
    displayName: member.displayName,
    title: member.title,
    bio: member.bio,
    bioHtml: member.bioHtml,
    publicEmail: member.publicEmail,
    secondaryEmail: member.secondaryEmail,
    websiteUrl: member.websiteUrl,
    researchInterests: member.researchInterests,
    office: member.office,
    displayNameEn: member.displayNameEn,
    titleEn: member.titleEn,
    bioHtmlEn: member.bioHtmlEn,
    researchInterestsEn: member.researchInterestsEn,
    officeEn: member.officeEn,
    avatarUpdatedAt: member.avatarUpdatedAt?.toISOString() ?? null,
    portraitUpdatedAt: member.portraitUpdatedAt?.toISOString() ?? null,
    ...(await memberWorks(id)),
    isListed: member.isListed,
    version: member.version,
    accountLinked: Boolean(member.centralIssuer && member.centralSubject),
    history: events.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
  };
});

export const applyMemberChange = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const actor = admin(identity);
  const change = validated(changeSchema, input);
  try {
    return await websiteDb().$transaction(async (tx) => {
      const data = {
        ...normalizeMemberProfile(change),
        isListed: change.isListed,
      };
      if (change.action === "create") {
        const id = newId();
        const slug = await freeSlug(
          tx,
          "member",
          memberSlugBase(data.displayNameEn || data.displayName, id),
        );
        const row = await tx.member.create({ data: { ...data, id, slug }, select: { id: true } });
        await tx.contentAudit.create({
          data: { ...actor, kind: "member", contentId: row.id, action: "create", version: 1 },
        });
        return { id: row.id, version: 1 };
      }
      const current = await tx.member.findUnique({
        where: { id: change.id },
        select: { slug: true },
      });
      const result = await tx.member.updateMany({
        where: { id: change.id, version: change.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (result.count !== 1 || !current) throw new MemberError("CONFLICT");
      if (change.slug !== undefined)
        await changeSlug(tx, "member", change.id, current.slug, change.slug);
      await tx.contentAudit.create({
        data: {
          ...actor,
          kind: "member",
          contentId: change.id,
          action: "update",
          version: change.version + 1,
        },
      });
      return { id: change.id, version: change.version + 1 };
    });
  } catch (error) {
    throw new MemberError(failure(error));
  }
});

const listedSchema = z.strictObject({
  id: idSchema,
  version: z.number().int().min(1),
  isListed: z.boolean(),
});

/** Public or not, from the directory tab; the version guards against a concurrent edit. */
export const applyMemberListed = createServerOnlyFn(async (identity: Identity, input: unknown) => {
  const actor = admin(identity);
  const change = validated(listedSchema, input);
  try {
    return await websiteDb().$transaction(async (tx) => {
      const result = await tx.member.updateMany({
        where: { id: change.id, version: change.version },
        data: { isListed: change.isListed, version: { increment: 1 } },
      });
      if (result.count !== 1) throw new MemberError("CONFLICT");
      await tx.contentAudit.create({
        data: {
          ...actor,
          kind: "member",
          contentId: change.id,
          action: change.isListed ? "list" : "unlist",
          version: change.version + 1,
        },
      });
      return { id: change.id, version: change.version + 1, isListed: change.isListed };
    });
  } catch (error) {
    throw new MemberError(failure(error));
  }
});

export const readOwnProfile = createServerOnlyFn(async (identity: Identity) => {
  const { memberId } = linkedMember(identity);
  const member = await websiteDb().member.findUnique({
    where: { id: memberId },
    select: profileSelect,
  });
  return member ? { ...member, ...(await memberWorks(memberId)) } : null;
});

export const applyOwnProfileChange = createServerOnlyFn(
  async (identity: Identity, input: unknown) => {
    const { memberId, ...actor } = linkedMember(identity);
    const change = validated(ownChangeSchema, input);
    try {
      return await websiteDb().$transaction(async (tx) => {
        const result = await tx.member.updateMany({
          where: { id: memberId, version: change.version },
          data: {
            ...normalizeMemberProfile(change),
            version: { increment: 1 },
          },
        });
        if (result.count !== 1) throw new MemberError("CONFLICT");
        await tx.contentAudit.create({
          data: {
            ...actor,
            kind: "member",
            contentId: memberId,
            action: "self-update",
            version: change.version + 1,
          },
        });
        return { id: memberId, version: change.version + 1 };
      });
    } catch (error) {
      throw new MemberError(failure(error));
    }
  },
);

export const getAdminMembers = createServerFn({ method: "GET" })
  .validator(listSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        state: "ready" as const,
        ...(await listAdminMembers(await currentIdentity(), data)),
      };
    } catch (error) {
      return { state: failure(error), items: [], nextCursor: null };
    }
  });

export const getAdminMember = createServerFn({ method: "GET" })
  .validator(z.strictObject({ id: idSchema }))
  .handler(async ({ data }) => {
    noStore();
    try {
      const item = await readAdminMember(await currentIdentity(), data);
      return item ? { state: "ready" as const, item } : { state: "not-found" as const };
    } catch (error) {
      return { state: failure(error) };
    }
  });

export const changeMember = createServerFn({ method: "POST" })
  .validator(changeSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, item: await applyMemberChange(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });

export const setMemberListed = createServerFn({ method: "POST" })
  .validator(listedSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return { ok: true as const, item: await applyMemberListed(await currentIdentity(), data) };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });

export const getOwnProfile = createServerFn({ method: "GET" }).handler(async () => {
  noStore();
  try {
    const identity = await currentIdentity();
    const item = await readOwnProfile(identity);
    return item
      ? {
          state: "ready" as const,
          item,
          canManageContent: hasLevel(identityLevel(identity), "editor"),
        }
      : { state: "FORBIDDEN" as const };
  } catch (error) {
    return { state: failure(error) };
  }
});

export const changeOwnProfile = createServerFn({ method: "POST" })
  .validator(ownChangeSchema)
  .handler(async ({ data }) => {
    noStore();
    try {
      return {
        ok: true as const,
        item: await applyOwnProfileChange(await currentIdentity(), data),
      };
    } catch (error) {
      return { ok: false as const, error: failure(error) };
    }
  });
