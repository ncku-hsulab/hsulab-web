import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity, isIdentityConfigured } from "@/features/auth/identity.server";
import { websiteDb } from "@/shared/server/db.server";

export const getWorkspaceSummary = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  const configured = isIdentityConfigured();
  if (identity?.state !== "authenticated" || !identity.member)
    return { identity, configured, summary: null };
  const db = websiteDb();
  const memberId = identity.member.id;
  const canManage = identity.roles.includes("admin");
  const [events, pending, drafts, pages, members, history] = await Promise.all([
    db.memberEvent.findMany({
      where: { memberId, status: "CONFIRMED", endsAt: { gt: new Date() } },
      orderBy: { startsAt: "asc" },
      take: 4,
      select: { id: true, title: true, startsAt: true },
    }),
    db.booking.count({
      where: { recipientId: memberId, status: "PENDING", expiresAt: { gt: new Date() } },
    }),
    canManage
      ? Promise.all([
          db.post.count({ where: { kind: "BLOG", status: "DRAFT" } }),
          db.post.count({ where: { kind: "NEWS", status: "DRAFT" } }),
          db.customPage.count({ where: { status: "DRAFT" } }),
        ])
      : Promise.resolve([]),
    db.customPage.findMany({
      where: { status: "PUBLISHED", visibility: "INTERNAL", showInNavigation: true },
      select: { slug: true, title: true, navigationLabel: true },
      orderBy: { title: "asc" },
      take: 30,
    }),
    canManage ? db.member.count() : Promise.resolve(0),
    canManage
      ? db.contentAudit.findMany({
          orderBy: { createdAt: "desc" },
          take: 20,
          select: {
            id: true,
            kind: true,
            action: true,
            createdAt: true,
            actorMemberId: true,
            contentId: true,
          },
        })
      : Promise.resolve([]),
  ]);
  // Name the actor and the item so the activity reads as "who did what to which".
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
  return {
    identity,
    configured,
    summary: {
      canManage,
      pages,
      pending,
      drafts: drafts.reduce((a, b) => a + b, 0),
      members,
      events: events.map((e) => ({ ...e, startsAt: e.startsAt.toISOString() })),
      history: history.map(({ contentId, actorMemberId, ...e }) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
        target: (e.kind === "member" ? names.get(contentId) : titles.get(contentId)) ?? null,
        actor: names.get(actorMemberId) ?? null,
      })),
    },
  };
});

export type WorkspaceSummary = Awaited<ReturnType<typeof getWorkspaceSummary>>;
