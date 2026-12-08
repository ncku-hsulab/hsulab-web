import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity, isIdentityConfigured } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import { readWorkspaceBadges } from "./workspace-badges.server";
import { readTabBar } from "./tab-bar.server";
import { websiteDb } from "@/server/db.server";
import { eventOccurrences } from "@/features/booking/server/calendar-time.server";
import { listAdminContent } from "@/features/content/server/content-admin.functions";
import { ACTIVITY_PAGE, activityCursor, nameActivity, readActivity } from "./activity.server";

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
  const [events, badges, pages, members, history, tabs] = await Promise.all([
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
    canManage ? readActivity(db, ACTIVITY_PAGE + 1) : Promise.resolve([]),
    // The phone tab bar, so it is right at first paint (never a default that then changes).
    readTabBar(memberId, level),
  ]);
  const named = await nameActivity(db, history.slice(0, ACTIVITY_PAGE));
  const lastEvent = named.at(-1);
  return {
    identity,
    configured,
    summary: {
      level,
      canManage,
      tabs,
      recentDrafts,
      pages,
      ...badges,
      members,
      events: events.map((e) => ({ ...e, startsAt: e.startsAt.toISOString() })),
      history: named,
      // Where 操作紀錄 continues after this first page.
      historyCursor: history.length > ACTIVITY_PAGE && lastEvent ? activityCursor(lastEvent) : null,
    },
  };
});

export type WorkspaceSummary = Awaited<ReturnType<typeof getWorkspaceSummary>>;
