import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity, isIdentityConfigured } from "@/features/auth/server/identity.server";
import { websiteDb } from "@/server/db.server";
import { eventOccurrences } from "@/features/booking/server/calendar-time.server";
import { listAdminContent } from "@/features/content/server/content-admin.functions";

export const getWorkspaceSummary = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  const configured = isIdentityConfigured();
  if (identity?.state !== "authenticated" || !identity.member)
    return { identity, configured, summary: null };
  const db = websiteDb();
  const memberId = identity.member.id;
  const canManage = identity.roles.includes("admin");
  const recentDrafts = canManage
    ? (await listAdminContent(identity, { status: "DRAFT" })).items.slice(0, 5).map((entry) => {
        const draft = entry.languages.find((language) => language.status === "DRAFT");
        return draft
          ? {
              ...entry,
              id: draft.id,
              title: `${draft.locale === "en" ? "English" : "中文"} · ${draft.title}`,
            }
          : entry;
      })
    : [];
  const [events, pending, drafts, pages, members, history] = await Promise.all([
    // The next occurrences (repeats expanded); meetings are named by their purpose.
    eventOccurrences(
      db,
      { memberId },
      { startsAt: new Date(), endsAt: new Date(Date.now() + 30 * 86_400_000) },
    ).then(async (found) => {
      const next = found.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).slice(0, 4);
      const bookingIds = next.map((item) => item.event.bookingId).filter(Boolean) as string[];
      const purposes = bookingIds.length
        ? await db.booking.findMany({
            where: { id: { in: bookingIds } },
            select: { id: true, purpose: true },
          })
        : [];
      return next.map(({ event, startsAt }) => ({
        id: `${event.id}:${startsAt.getTime()}`,
        title: purposes.find((row) => row.id === event.bookingId)?.purpose ?? event.title,
        startsAt,
      }));
    }),
    db.bookingParticipant.count({
      where: {
        memberId,
        response: "PENDING",
        expiresAt: { gt: new Date() },
        booking: { status: { in: ["PENDING", "CONFIRMED"] } },
      },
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
      recentDrafts,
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
