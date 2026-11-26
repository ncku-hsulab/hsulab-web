import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity, isIdentityConfigured } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { readWorkspaceBadges } from "./workspace-badges.server";
import { websiteDb } from "@/server/db.server";
import { eventOccurrences } from "@/features/booking/server/calendar-time.server";
import { listAdminContent } from "@/features/content/server/content-admin.functions";
import { readTourVersion } from "@/features/tour/server/tour-progress.server";
import { tourDue } from "@/features/tour/lib/tour-version";

export const getWorkspaceSummary = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  const configured = isIdentityConfigured();
  if (identity?.state !== "authenticated" || !identity.member)
    return { identity, configured, summary: null };
  const db = websiteDb();
  const memberId = identity.member.id;
  // A linked identity always carries at least one website role.
  const level = identityLevel(identity) ?? "member";
  // Administrators manage members and read the activity log; drafts follow content access.
  const canManage = level === "admin";
  // Members see their own blog drafts; the listing applies that scope on the server.
  const recentDrafts = (await listAdminContent(identity, { status: "DRAFT" })).items
    .slice(0, 5)
    .map((entry) => {
      const draft = entry.languages.find((language) => language.status === "DRAFT");
      return draft
        ? {
            ...entry,
            id: draft.id,
            title: `${draft.locale === "en" ? "English" : "中文"} · ${draft.title}`,
          }
        : entry;
    });
  const [events, badges, pages, members, history, tourVersion] = await Promise.all([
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
    readWorkspaceBadges(memberId, level),
    db.customPage.findMany({
      where: { status: "PUBLISHED", visibility: "INTERNAL", menuPlacement: { not: "NONE" } },
      select: { slug: true, title: true, navigationLabel: true },
      orderBy: [{ menuPosition: "asc" }, { title: "asc" }],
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
    // A missing table or row must not take the workspace down; the offer simply waits.
    readTourVersion(memberId).catch(() => Number.MAX_SAFE_INTEGER),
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
      level,
      canManage,
      /** Offer the guided tour: this revision is neither finished nor closed. */
      tourDue: tourDue(tourVersion),
      recentDrafts,
      pages,
      ...badges,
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
