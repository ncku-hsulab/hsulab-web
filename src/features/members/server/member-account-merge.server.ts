import type { Prisma } from "@/generated/prisma/client.js";
import { websiteDb } from "@/server/db.server";
import { isWriteConflict } from "@/server/write-conflict.server";
import { MemberError } from "./member-guard.server";
import { notify } from "@/features/notifications/server/notify.server";
import { siteAdminIds } from "@/features/notifications/server/admin-recipients.server";
import { memberBoundTopic } from "./membership-topics";

import { purgeMember } from "./member-purge.server";

/**
 * Moving a central account from one member profile to another.
 *
 * Login creates a private member when a verified account has none, so an account an
 * administrator wants on a curated profile is often already held by such a profile.
 * Taking it over moves that person's activity (bookings, bylines, availability,
 * notifications, devices) onto the chosen profile and deletes the holder in one
 * transaction. Anything both profiles already share collapses into the chosen one;
 * the holder's own profile text, photos and listing are discarded.
 */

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
type Settings = "bookingSettings" | "notificationPreference" | "calendarFeed";

export async function previewTakeover(tx: Prisma.TransactionClient, { targetId, holderId }: Pair) {
  if (targetId === holderId) throw new MemberError("INVALID");
  const [target, holder] = await Promise.all(
    [targetId, holderId].map((id) =>
      tx.member.findUnique({
        where: { id },
        include: {
          bookingSettings: { select: { memberId: true } },
          notificationSettings: { select: { memberId: true } },
          calendarFeed: { select: { memberId: true } },
          _count: {
            select: {
              notificationPreferences: true,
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
  const involves = (memberId: string) => ({
    OR: [{ requesterId: memberId }, { participants: { some: { memberId } } }],
  });
  const shared = await tx.booking.count({
    where: { AND: [involves(holderId), involves(targetId)] },
  });
  const c = holder._count;
  // Notification settings are the category switches and quiet hours together.
  const has = (member: typeof holder, key: Settings) =>
    key === "notificationPreference"
      ? member._count.notificationPreferences > 0 || Boolean(member.notificationSettings)
      : Boolean(member[key]);
  const keepsOwn = (key: Settings) => has(holder, key) && has(target, key);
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
      notifyLevel: holder.notifyLevel,
      notifyLevelObservedAt: holder.notifyLevelObservedAt,
      identityRevokedAt: holder.identityRevokedAt,
    },
    moves: {
      bookings: c.requestedBookings + c.participations,
      bylines: c.authorships + c.postAuthorships,
      events: c.events,
      availability:
        c.availabilityRules + c.availabilityExceptions + (holder.bookingSettings ? 1 : 0),
      notifications: c.notifications + (has(holder, "notificationPreference") ? 1 : 0),
      devices: c.pushSubscriptions,
      calendarFeed: holder.calendarFeed ? 1 : 0,
    },
    // Bookings both profiles are in become one entry on the kept profile.
    shared,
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
    photos: [
      ...(holder.avatarUpdatedAt ? (["avatar"] as const) : []),
      ...(holder.portraitUpdatedAt ? (["portrait"] as const) : []),
    ],
  };
}

/** Moves everything that does not collide onto the target, then purges the holder. */
export async function applyTakeover(
  tx: Prisma.TransactionClient,
  pair: Pair,
  preview: Awaited<ReturnType<typeof previewTakeover>>,
) {
  const { targetId, holderId } = pair;
  const from = { memberId: holderId };
  const to = { memberId: targetId };
  await tx.booking.updateMany({
    where: { requesterId: holderId },
    data: { requesterId: targetId },
  });
  // The organizer is never also an invitee of their own booking.
  await tx.$executeRaw`
    DELETE FROM "BookingParticipant" p USING "Booking" b
    WHERE p."bookingId" = b.id AND b."requesterId" = ${targetId} AND p."memberId" = ${targetId}`;
  await tx.$executeRaw`
    UPDATE "BookingParticipant" p SET "memberId" = ${targetId}
    WHERE p."memberId" = ${holderId}
      AND NOT EXISTS (SELECT 1 FROM "Booking" b WHERE b.id = p."bookingId" AND b."requesterId" = ${targetId})
      AND NOT EXISTS (SELECT 1 FROM "BookingParticipant" o WHERE o."bookingId" = p."bookingId" AND o."memberId" = ${targetId})`;
  await tx.bookingParticipant.updateMany({
    where: { invitedById: holderId },
    data: { invitedById: targetId },
  });
  await tx.$executeRaw`
    UPDATE "MemberEvent" e SET "memberId" = ${targetId}
    WHERE e."memberId" = ${holderId}
      AND (e."bookingId" IS NULL OR NOT EXISTS (
        SELECT 1 FROM "MemberEvent" o WHERE o."bookingId" = e."bookingId" AND o."memberId" = ${targetId}))`;
  for (const table of ["PublicationAuthor", "PostAuthor"] as const) {
    const parent = table === "PublicationAuthor" ? "publicationId" : "postId";
    // Bylines the target already holds on the same work are dropped instead of doubled.
    await tx.$executeRawUnsafe(
      `DELETE FROM "${table}" a WHERE a."memberId" = $1 AND EXISTS (
         SELECT 1 FROM "${table}" o WHERE o."${parent}" = a."${parent}" AND o."memberId" = $2)`,
      holderId,
      targetId,
    );
    await tx.$executeRawUnsafe(
      `UPDATE "${table}" SET "memberId" = $2 WHERE "memberId" = $1`,
      holderId,
      targetId,
    );
  }
  await tx.availabilityRule.updateMany({ where: from, data: to });
  await tx.availabilityException.updateMany({ where: from, data: to });
  await tx.pushSubscription.updateMany({ where: from, data: to });
  await tx.notification.updateMany({
    where: { recipientId: holderId },
    data: { recipientId: targetId },
  });
  await tx.notification.updateMany({
    where: { actorId: holderId },
    data: { actorId: targetId },
  });
  const tables = {
    bookingSettings: [tx.bookingSettings],
    notificationPreference: [tx.notificationPreference, tx.notificationSettings],
    calendarFeed: [tx.calendarFeed],
  };
  for (const key of ["bookingSettings", "notificationPreference", "calendarFeed"] as const) {
    for (const table of tables[key]) {
      const model = table as unknown as {
        deleteMany(args: object): Promise<unknown>;
        updateMany(args: object): Promise<unknown>;
      };
      if (preview.replaced.includes(key)) await model.deleteMany({ where: from });
      else await model.updateMany({ where: from, data: to });
    }
  }
  // The same person acted under both ids; keep their history attributed to one profile.
  await tx.contentAudit.updateMany({
    where: { actorMemberId: holderId },
    data: { actorMemberId: targetId },
  });
  // What remains collided with the target (a shared booking's duplicate entries).
  if (!(await purgeMember(tx, preview.holder))) throw new MemberError("CONFLICT");
}

type Credentials = Pick<
  Prisma.TransactionClient,
  "pushSubscription" | "calendarFeed" | "notificationActionToken"
>;

/** Whether a link change hands the profile to a different central account (or to none). */
export function changesAccount(
  before: { centralIssuer: string | null; centralSubject: string | null } | null,
  next: { issuer: string; subject: string | null },
) {
  if (!before) return true;
  if (!next.subject) return before.centralSubject !== null;
  return before.centralSubject !== next.subject || before.centralIssuer !== next.issuer;
}

/**
 * What lets a profile reach a person without a session: push devices, the ICS feed and
 * unused push action tokens. They belong to whoever was signed in when they were made, so
 * they go when the profile's account changes; the next account sets up its own.
 */
export async function dropSessionlessCredentials(tx: Credentials, memberId: string) {
  await tx.pushSubscription.deleteMany({ where: { memberId } });
  await tx.calendarFeed.deleteMany({ where: { memberId } });
  await tx.notificationActionToken.deleteMany({
    where: { usedAt: null, notification: { recipientId: memberId } },
  });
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
        let photos: readonly ("avatar" | "portrait")[] = [];
        let notificationEmail: string | null = null;
        let notificationEmailObservedAt: Date | null = null;
        let notifyLevel: string | null = null;
        let notifyLevelObservedAt: Date | null = null;
        let identityRevokedAt: Date | null = null;
        // Same fixed lock order as the takeover below, so concurrent changes cannot deadlock.
        for (const id of [data.id, ...(data.takeover ? [data.takeover.holderId] : [])].sort())
          await tx.$queryRaw`SELECT id FROM "Member" WHERE id = ${id} FOR UPDATE`;
        const before = await tx.member.findUnique({
          where: { id: data.id },
          select: { centralIssuer: true, centralSubject: true, identityRevokedAt: true },
        });
        // Unchanged account: keep its devices, feed and Portal status.
        if (!changesAccount(before, { issuer: admin.issuer, subject: data.subject }))
          identityRevokedAt = before?.identityRevokedAt ?? null;
        // Before a takeover moves the holder's own devices and feed in.
        else await dropSessionlessCredentials(tx, data.id);
        if (data.takeover) {
          const pair = { targetId: data.id, holderId: data.takeover.holderId };
          // Lock both profiles in a fixed order so concurrent takeovers cannot deadlock.
          for (const id of [pair.targetId, pair.holderId].sort())
            await tx.$queryRaw`SELECT id FROM "Member" WHERE id = ${id} FOR UPDATE`;
          const preview = await previewTakeover(tx, pair);
          if (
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
          photos = preview.photos;
          // The holder's snapshot came from the same verified login; keep it for delivery.
          notificationEmail = preview.holder.notificationEmail;
          notificationEmailObservedAt = preview.holder.notificationEmailObservedAt;
          notifyLevel = preview.holder.notifyLevel;
          notifyLevelObservedAt = preview.holder.notifyLevelObservedAt;
          identityRevokedAt = preview.holder.identityRevokedAt;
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
            // The role snapshot belongs to the account; the next sign-in refreshes it.
            notifyLevel,
            notifyLevelObservedAt,
            identityRevokedAt,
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
        if (data.subject) {
          const bound = await tx.member.findUniqueOrThrow({
            where: { id: data.id },
            select: { displayName: true },
          });
          await notify(tx, memberBoundTopic, {
            recipients: await siteAdminIds(tx),
            subject: { type: "member", id: data.id },
            actorId: admin.memberId,
            data: { name: bound.displayName, origin: "link" },
            dedupeKey: `membership.member_bound:${data.id}:${data.version + 1}`,
          });
        }
        return { id: data.id, version: data.version + 1, photos };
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
