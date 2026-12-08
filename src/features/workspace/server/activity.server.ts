import type { websiteDb } from "@/server/db.server";

type Db = ReturnType<typeof websiteDb>;

/** Rows per page of 操作紀錄. */
export const ACTIVITY_PAGE = 50;

export const activitySelect = {
  id: true,
  kind: true,
  action: true,
  createdAt: true,
  actorMemberId: true,
  contentId: true,
} as const;

type AuditRow = {
  id: string;
  kind: string;
  action: string;
  createdAt: Date;
  actorMemberId: string;
  contentId: string;
};

/** A page's position: the last row's time and id, so equal times never skip or repeat a row. */
export const activityCursor = (row: { createdAt: string; id: string }) =>
  `${row.createdAt}_${row.id}`;

export function parseActivityCursor(cursor: string) {
  const at = cursor.indexOf("_");
  const createdAt = new Date(cursor.slice(0, at));
  const id = cursor.slice(at + 1);
  return at > 0 && !Number.isNaN(createdAt.getTime()) && id ? { createdAt, id } : null;
}

/** Audit rows newest first, after `cursor` when given. */
export function readActivity(db: Db, take: number, cursor?: { createdAt: Date; id: string }) {
  return db.contentAudit.findMany({
    where: cursor
      ? {
          OR: [
            { createdAt: { lt: cursor.createdAt } },
            { createdAt: cursor.createdAt, id: { lt: cursor.id } },
          ],
        }
      : undefined,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: activitySelect,
  });
}

/** Names the actor and the item, so the activity reads as "who did what to which". */
export async function nameActivity(db: Db, history: AuditRow[]) {
  const ids = (kinds: string[]) => [
    ...new Set(history.filter((e) => kinds.includes(e.kind)).map((e) => e.contentId)),
  ];
  const [posts, pagesById, publications, people] = history.length
    ? await Promise.all([
        db.post.findMany({
          where: { id: { in: ids(["blog", "news"]) } },
          select: { id: true, title: true },
        }),
        db.customPage.findMany({
          where: { id: { in: ids(["page"]) } },
          select: { id: true, title: true },
        }),
        db.publication.findMany({
          where: { id: { in: ids(["publication"]) } },
          select: { id: true, title: true },
        }),
        db.member.findMany({
          where: {
            id: { in: [...new Set([...ids(["member"]), ...history.map((e) => e.actorMemberId)])] },
          },
          select: { id: true, displayName: true },
        }),
      ])
    : [[], [], [], []];
  const titles = new Map<string, string>([
    ...posts.map((row) => [row.id, row.title] as const),
    ...pagesById.map((row) => [row.id, row.title] as const),
    ...publications.map((row) => [row.id, row.title] as const),
  ]);
  const names = new Map(people.map((row) => [row.id, row.displayName] as const));
  return history.map(({ contentId, actorMemberId, ...e }) => ({
    ...e,
    createdAt: e.createdAt.toISOString(),
    target: (e.kind === "member" ? names.get(contentId) : titles.get(contentId)) ?? null,
    actor: names.get(actorMemberId) ?? null,
  }));
}
