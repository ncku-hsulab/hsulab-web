import type { Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { isWriteConflict } from "@/server/write-conflict.server";
import { MemberError } from "./member-guard.server";

/**
 * Moving a central account from one member profile to another.
 *
 * Login creates a private member when a verified account has none, so an account an
 * administrator wants on a curated profile is often already held by such a profile.
 * Taking it over moves that person's activity (bookings, availability, notifications,
 * devices) onto the chosen profile and deletes the holder in one transaction. Curated
 * content (public listing, authorship, photos) blocks it: those need a human decision.
 */

export type Blocker = "listed" | "authorships" | "posts" | "photos" | "shared-booking";

const profileFields = {
  title: "職稱",
  bio: "自介",
  bioHtml: "自介",
  researchInterests: "研究興趣",
  office: "辦公室",
  publicEmail: "公開 Email",
  secondaryEmail: "其他 Email",
  websiteUrl: "個人網站",
  displayNameEn: "英文姓名",
  titleEn: "英文職稱",
  bioHtmlEn: "英文自介",
  researchInterestsEn: "英文研究興趣",
  officeEn: "英文辦公室",
} as const;

type Pair = { targetId: string; holderId: string };

export async function previewTakeover(tx: Prisma.TransactionClient, { targetId, holderId }: Pair) {
  if (targetId === holderId) throw new MemberError("INVALID");
  const [target, holder] = await Promise.all(
    [targetId, holderId].map((id) =>
      tx.member.findUnique({
        where: { id },
        include: {
          bookingSettings: { select: { memberId: true } },
          notificationPreference: { select: { memberId: true } },
          calendarFeed: { select: { memberId: true } },
          _count: {
            select: {
              authorships: true,
              postAuthorships: true,
              availabilityRules: true,
              availabilityExceptions: true,
              requestedBookings: true,
              participations: true,
              events: true,
              notifications: true,
              pushSubscriptions: true,
            },
          },
        },
      }),
    ),
  );
  if (!target || !holder || !holder.centralIssuer || !holder.centralSubject)
    throw new MemberError("CONFLICT");
  const [sharedParticipations, sharedEvents] = await Promise.all([
    tx.bookingParticipant.count({
      where: {
        memberId: holderId,
        booking: { participants: { some: { memberId: targetId } } },
      },
    }),
    tx.memberEvent.count({
      where: {
        memberId: holderId,
        bookingId: { not: null },
        booking: { events: { some: { memberId: targetId } } },
      },
    }),
  ]);
  const blockers: Blocker[] = [];
  if (holder.isListed) blockers.push("listed");
  if (holder._count.authorships) blockers.push("authorships");
  if (holder._count.postAuthorships) blockers.push("posts");
  if (holder.avatarUpdatedAt || holder.portraitUpdatedAt) blockers.push("photos");
  if (sharedParticipations || sharedEvents) blockers.push("shared-booking");
  const c = holder._count;
  // One-to-one settings move only when the target has none; otherwise the target's stay.
  const keepsOwn = (key: "bookingSettings" | "notificationPreference" | "calendarFeed") =>
    Boolean(holder[key] && target[key]);
  return {
    target: { id: target.id, version: target.version, linked: Boolean(target.centralSubject) },
    holder: {
      id: holder.id,
      version: holder.version,
      displayName: holder.displayName,
      isListed: holder.isListed,
      issuer: holder.centralIssuer,
      subject: holder.centralSubject,
      notificationEmail: holder.notificationEmail,
      notificationEmailObservedAt: holder.notificationEmailObservedAt,
    },
    moves: {
      bookings: c.requestedBookings + c.participations + c.events,
      availability:
        c.availabilityRules + c.availabilityExceptions + (holder.bookingSettings ? 1 : 0),
      notifications: c.notifications + (holder.notificationPreference ? 1 : 0),
      devices: c.pushSubscriptions,
      calendarFeed: holder.calendarFeed ? 1 : 0,
    },
    // Settings the target already has win; the holder's copy is discarded.
    replaced: (["bookingSettings", "notificationPreference", "calendarFeed"] as const).filter(
      keepsOwn,
    ),
    discardedProfile: [
      ...new Set(
        (Object.keys(profileFields) as (keyof typeof profileFields)[])
          .filter((key) => holder[key]?.trim())
          .map((key) => profileFields[key]),
      ),
    ],
    blockers,
  };
}

/** Moves every remaining relation from holder to target, then deletes the holder. */
export async function applyTakeover(
  tx: Prisma.TransactionClient,
  pair: Pair,
  preview: Awaited<ReturnType<typeof previewTakeover>>,
) {
  const { targetId, holderId } = pair;
  const from = { memberId: holderId };
  await tx.booking.updateMany({
    where: { requesterId: holderId },
    data: { requesterId: targetId },
  });
  await tx.bookingParticipant.updateMany({ where: from, data: { memberId: targetId } });
  await tx.bookingParticipant.updateMany({
    where: { invitedById: holderId },
    data: { invitedById: targetId },
  });
  await tx.memberEvent.updateMany({ where: from, data: { memberId: targetId } });
  await tx.availabilityRule.updateMany({ where: from, data: { memberId: targetId } });
  await tx.availabilityException.updateMany({ where: from, data: { memberId: targetId } });
  await tx.pushSubscription.updateMany({ where: from, data: { memberId: targetId } });
  await tx.notificationOutbox.updateMany({
    where: { recipientId: holderId },
    data: { recipientId: targetId },
  });
  await tx.notificationOutbox.updateMany({
    where: { actorId: holderId },
    data: { actorId: targetId },
  });
  const to = { memberId: targetId };
  if (preview.replaced.includes("bookingSettings"))
    await tx.bookingSettings.deleteMany({ where: from });
  else await tx.bookingSettings.updateMany({ where: from, data: to });
  if (preview.replaced.includes("notificationPreference"))
    await tx.notificationPreference.deleteMany({ where: from });
  else await tx.notificationPreference.updateMany({ where: from, data: to });
  if (preview.replaced.includes("calendarFeed")) await tx.calendarFeed.deleteMany({ where: from });
  else await tx.calendarFeed.updateMany({ where: from, data: to });
  // The same person acted under both ids; keep their history attributed to one profile.
  await tx.contentAudit.updateMany({
    where: { actorMemberId: holderId },
    data: { actorMemberId: targetId },
  });
  const removed = await tx.member.deleteMany({
    where: { id: holderId, version: preview.holder.version },
  });
  if (removed.count !== 1) throw new MemberError("CONFLICT");
}

type Admin = { issuer: string; subject: string; memberId: string };
type LinkInput = {
  id: string;
  version: number;
  subject: string | null;
  takeover?: { holderId: string; holderVersion: number };
};

/**
 * Binds, unbinds or takes over a central account. The caller has already verified the
 * administrator and that the account exists in Portal; this owns the database invariants.
 */
export async function linkAccount(admin: Admin, data: LinkInput) {
  if (data.takeover && !data.subject) throw new MemberError("INVALID");
  const actor = {
    actorIssuer: admin.issuer,
    actorSubject: admin.subject,
    actorMemberId: admin.memberId,
  };
  try {
    return await websiteDb().$transaction(
      async (tx) => {
        let notificationEmail: string | null = null;
        let notificationEmailObservedAt: Date | null = null;
        if (data.takeover) {
          const pair = { targetId: data.id, holderId: data.takeover.holderId };
          // Lock both profiles in a fixed order so concurrent takeovers cannot deadlock.
          for (const id of [pair.targetId, pair.holderId].sort())
            await tx.$queryRaw`SELECT id FROM "Member" WHERE id = ${id} FOR UPDATE`;
          const preview = await previewTakeover(tx, pair);
          if (
            preview.blockers.length ||
            preview.target.linked ||
            preview.target.version !== data.version ||
            preview.holder.version !== data.takeover.holderVersion ||
            preview.holder.issuer !== admin.issuer ||
            preview.holder.subject !== data.subject
          )
            throw new MemberError("CONFLICT");
          await tx.member.update({
            where: { id: pair.holderId },
            data: { centralIssuer: null, centralSubject: null },
          });
          await applyTakeover(tx, pair, preview);
          // The holder's snapshot came from the same verified login; keep it for delivery.
          notificationEmail = preview.holder.notificationEmail;
          notificationEmailObservedAt = preview.holder.notificationEmailObservedAt;
          await tx.contentAudit.create({
            data: {
              ...actor,
              actorMemberId: admin.memberId === pair.holderId ? pair.targetId : admin.memberId,
              kind: "member",
              contentId: pair.holderId,
              action: "merged-away",
              version: preview.holder.version + 1,
            },
          });
        }
        const changed = await tx.member.updateMany({
          where: { id: data.id, version: data.version },
          data: {
            centralIssuer: data.subject ? admin.issuer : null,
            centralSubject: data.subject,
            notificationEmail,
            notificationEmailObservedAt,
            version: { increment: 1 },
          },
        });
        if (changed.count !== 1) throw new MemberError("CONFLICT");
        await tx.contentAudit.create({
          data: {
            ...actor,
            // An administrator taking over their own login now acts as the kept profile.
            actorMemberId: data.takeover?.holderId === admin.memberId ? data.id : admin.memberId,
            kind: "member",
            contentId: data.id,
            action: data.takeover ? "merge-account" : data.subject ? "link" : "unlink",
            version: data.version + 1,
          },
        });
        return { id: data.id, version: data.version + 1 };
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (isWriteConflict(error)) throw new MemberError("CONFLICT");
    if (error && typeof error === "object" && "code" in error && error.code === "P2002")
      throw new LinkedElsewhere();
    throw error;
  }
}

/** The account is already bound to another profile and no takeover was requested. */
export class LinkedElsewhere extends Error {}
