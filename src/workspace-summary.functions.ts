import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity, isIdentityConfigured } from "./identity.server";
import { websiteDb } from "./db.server";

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
          select: { id: true, kind: true, action: true, createdAt: true, actorMemberId: true },
        })
      : Promise.resolve([]),
  ]);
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
      history: history.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    },
  };
});
