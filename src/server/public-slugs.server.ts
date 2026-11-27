import type { Prisma } from "@/generated/prisma/client.js";
import { slugProblem, uniqueSlug } from "@/lib/public-slug";

type Db = Prisma.TransactionClient;
export type SlugKind = "member" | "publication";

export class SlugError extends Error {
  constructor(public readonly code: "INVALID" | "RESERVED" | "DUPLICATE_SLUG") {
    super(code);
  }
}

/** The row that holds `slug` now, or held it earlier (history); `exceptId` is ignored. */
async function holder(db: Db, kind: SlugKind, slug: string) {
  if (kind === "member") {
    const [current, history] = await Promise.all([
      db.member.findUnique({ where: { slug }, select: { id: true } }),
      db.memberSlugHistory.findUnique({ where: { slug }, select: { memberId: true } }),
    ]);
    return current?.id ?? history?.memberId ?? null;
  }
  const [current, history] = await Promise.all([
    db.publication.findUnique({ where: { slug }, select: { id: true } }),
    db.publicationSlugHistory.findUnique({ where: { slug }, select: { publicationId: true } }),
  ]);
  return current?.id ?? history?.publicationId ?? null;
}

/** The first free variant of `base` (base, base-2, …); a row may reuse its own old slugs. */
export function freeSlug(db: Db, kind: SlugKind, base: string, ownId?: string) {
  return uniqueSlug(base, async (slug) => {
    const owner = await holder(db, kind, slug);
    return owner !== null && owner !== ownId;
  });
}

/**
 * Gives a row a new public address. The old one is kept in the history so its links
 * redirect; a slug another row uses or used is refused.
 */
export async function changeSlug(db: Db, kind: SlugKind, id: string, from: string, to: string) {
  if (from === to) return;
  const problem = slugProblem(to);
  if (problem) throw new SlugError(problem);
  const owner = await holder(db, kind, to);
  if (owner !== null && owner !== id) throw new SlugError("DUPLICATE_SLUG");
  if (kind === "member") {
    await db.memberSlugHistory.deleteMany({ where: { slug: to, memberId: id } });
    await db.member.update({ where: { id }, data: { slug: to } });
    await db.memberSlugHistory.createMany({
      data: [{ slug: from, memberId: id }],
      skipDuplicates: true,
    });
  } else {
    await db.publicationSlugHistory.deleteMany({ where: { slug: to, publicationId: id } });
    await db.publication.update({ where: { id }, data: { slug: to } });
    await db.publicationSlugHistory.createMany({
      data: [{ slug: from, publicationId: id }],
      skipDuplicates: true,
    });
  }
}

export type Resolved = { id: string; slug: string; redirect: boolean };

/**
 * A public address: the current slug, else an earlier one (redirect), else the row id
 * (redirect; for internal links and bookmarks). Visibility is the caller's check.
 */
export async function resolvePublicSlug(
  db: Db,
  kind: SlugKind,
  value: string,
): Promise<Resolved | null> {
  const select = { id: true, slug: true } as const;
  if (kind === "member") {
    const current = await db.member.findUnique({ where: { slug: value }, select });
    if (current) return { ...current, redirect: false };
    const moved = await db.memberSlugHistory.findUnique({
      where: { slug: value },
      select: { member: { select } },
    });
    if (moved) return { ...moved.member, redirect: true };
    const row = await db.member.findUnique({ where: { id: value }, select });
    return row ? { ...row, redirect: true } : null;
  }
  const current = await db.publication.findUnique({ where: { slug: value }, select });
  if (current) return { ...current, redirect: false };
  const moved = await db.publicationSlugHistory.findUnique({
    where: { slug: value },
    select: { publication: { select } },
  });
  if (moved) return { ...moved.publication, redirect: true };
  const row = await db.publication.findUnique({ where: { id: value }, select });
  return row ? { ...row, redirect: true } : null;
}
