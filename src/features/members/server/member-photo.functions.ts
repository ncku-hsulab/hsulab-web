import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { identityLevel } from "@/features/auth/server/permissions.server";
import {
  deletePhoto,
  maxPhotoBytes,
  PhotoError,
  processPhoto,
  putPhoto,
  type Crop,
  type PhotoKind,
} from "./media.server";
import { FixedWindowLimiter } from "@/server/rate-limit.server";

type Identity = Awaited<ReturnType<typeof currentIdentity>>;
export type MemberPhotoCode = Code;
type Code =
  | "FORBIDDEN"
  | "INVALID"
  | "TOO_LARGE"
  | "UNSUPPORTED"
  | "NOT_FOUND"
  | "RATE_LIMIT"
  | "UNAVAILABLE";

/** Photo uploads per member: a few a minute is ample for a profile. */
const photoUploads = new FixedWindowLimiter(20, 60_000);

const idSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
export const photoKindSchema = z.enum(["avatar", "portrait"]);
const kindSchema = photoKindSchema;
export const cropSchema = z.strictObject({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().gt(0).max(1),
  height: z.number().gt(0).max(1),
});
const timestampField = { avatar: "avatarUpdatedAt", portrait: "portraitUpdatedAt" } as const;

class MemberPhotoError extends Error {
  constructor(public readonly code: Code) {
    super(code);
  }
}

/** Members change their own photos; administrators may change anyone's. */
function authorize(identity: Identity, memberId: string) {
  if (identity?.state === "unavailable") throw new MemberPhotoError("UNAVAILABLE");
  if (identity?.state !== "authenticated" || !identity.member)
    throw new MemberPhotoError("FORBIDDEN");
  if (identity.member.id !== memberId && identityLevel(identity) !== "admin")
    throw new MemberPhotoError("FORBIDDEN");
  return {
    actorIssuer: identity.issuer,
    actorSubject: identity.subject,
    actorMemberId: identity.member.id,
  };
}

/** Server-only: it reads `PhotoError` from `media.server`, which must stay out of the client build. */
export const memberPhotoFailure = createServerOnlyFn((error: unknown): Code => {
  if (error instanceof MemberPhotoError || error instanceof PhotoError) return error.code;
  console.error("Website member photo operation failed");
  return "UNAVAILABLE";
});

export const storeMemberPhoto = createServerOnlyFn(
  async (
    identity: Identity,
    /** crop null: the centred area at the kind's aspect ratio. */
    input: { memberId: string; kind: PhotoKind; crop: Crop | null; bytes: Buffer },
  ) => {
    const actor = authorize(identity, input.memberId);
    if (photoUploads.take(actor.actorMemberId)) throw new MemberPhotoError("RATE_LIMIT");
    const db = websiteDb();
    const member = await db.member.findUnique({
      where: { id: input.memberId },
      select: { id: true, version: true },
    });
    if (!member) throw new MemberPhotoError("NOT_FOUND");
    const webp = await processPhoto(input.bytes, input.kind, input.crop);
    await putPhoto(member.id, input.kind, webp);
    const updatedAt = new Date();
    await db.$transaction([
      db.member.update({
        where: { id: member.id },
        data: { [timestampField[input.kind]]: updatedAt },
      }),
      db.contentAudit.create({
        data: {
          ...actor,
          kind: "member",
          contentId: member.id,
          action: `${input.kind}-set`,
          version: member.version,
        },
      }),
    ]);
    return { kind: input.kind, updatedAt: updatedAt.toISOString() };
  },
);

export const removeStoredMemberPhoto = createServerOnlyFn(
  async (identity: Identity, input: { memberId: string; kind: PhotoKind }) => {
    const actor = authorize(identity, input.memberId);
    const db = websiteDb();
    const member = await db.member.findUnique({
      where: { id: input.memberId },
      select: { id: true, version: true },
    });
    if (!member) throw new MemberPhotoError("NOT_FOUND");
    await db.$transaction([
      db.member.update({ where: { id: member.id }, data: { [timestampField[input.kind]]: null } }),
      db.contentAudit.create({
        data: {
          ...actor,
          kind: "member",
          contentId: member.id,
          action: `${input.kind}-remove`,
          version: member.version,
        },
      }),
    ]);
    // The record goes first: a failed delete only leaves an unreachable object behind.
    await deletePhoto(member.id, input.kind).catch(() => {
      console.error("Website member photo object could not be deleted");
    });
    return { kind: input.kind };
  },
);

/** Multipart upload: memberId, kind, crop (JSON fractions) and the image file. */
export const uploadMemberPhoto = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) throw new Error("Expected form data");
    return data;
  })
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const file = data.get("file");
      const parsed = z
        .object({ memberId: idSchema, kind: kindSchema, crop: cropSchema })
        .safeParse({
          memberId: data.get("memberId"),
          kind: data.get("kind"),
          crop: JSON.parse(String(data.get("crop") ?? "null")),
        });
      if (!parsed.success || !(file instanceof File)) throw new MemberPhotoError("INVALID");
      if (file.size > maxPhotoBytes) throw new MemberPhotoError("TOO_LARGE");
      const result = await storeMemberPhoto(await currentIdentity(), {
        ...parsed.data,
        bytes: Buffer.from(await file.arrayBuffer()),
      });
      return { ok: true as const, ...result };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof SyntaxError ? "INVALID" : memberPhotoFailure(error),
      };
    }
  });

export const removeMemberPhoto = createServerFn({ method: "POST" })
  .validator(z.strictObject({ memberId: idSchema, kind: kindSchema }))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      return {
        ok: true as const,
        ...(await removeStoredMemberPhoto(await currentIdentity(), data)),
      };
    } catch (error) {
      return { ok: false as const, error: memberPhotoFailure(error) };
    }
  });
