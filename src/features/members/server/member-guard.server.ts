import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { currentIdentity } from "@/features/auth/server/identity.server";
import { auditActor, identityLevel, requireAdmin } from "@/features/auth/server/permissions.server";
import { SlugError } from "@/server/public-slugs.server";

/** Shared checks for the member admin and directory server functions (server only). */

export const idSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

export type Identity = Awaited<ReturnType<typeof currentIdentity>>;
export type Code =
  | "FORBIDDEN"
  | "INVALID"
  | "CONFLICT"
  | "DUPLICATE_SLUG"
  | "ALT_REQUIRED"
  | "UNAVAILABLE";

/** An image in a biography without alternative text (1-based position in that field). */
export type MissingAlt = { field: "bioHtml" | "bioHtmlEn"; id: string; position: number };

export class MemberError extends Error {
  constructor(
    public readonly code: Code,
    /** ALT_REQUIRED: the images that need alternative text. */
    public readonly missingAlt?: MissingAlt[],
  ) {
    super(code);
  }
}

/** Member management is for website administrators only. */
export function admin(identity: Identity) {
  return auditActor(requireAdmin(identity, (code) => new MemberError(code)));
}

/**
 * The signed-in member, for editing their own profile. `level` only decides which uploaded
 * images they may place (a linked account without a website role places only its own).
 */
export function linkedMember(identity: Identity) {
  if (identity?.state === "unavailable") throw new MemberError("UNAVAILABLE");
  if (identity?.state !== "authenticated" || !identity.member) throw new MemberError("FORBIDDEN");
  return {
    memberId: identity.member.id,
    actorIssuer: identity.issuer,
    actorSubject: identity.subject,
    actorMemberId: identity.member.id,
    level: identityLevel(identity) ?? ("member" as const),
  };
}

export function validated<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new MemberError("INVALID");
  return result.data;
}

export function failure(error: unknown): Code {
  if (error instanceof MemberError) return error.code;
  if (error instanceof SlugError) return error.code === "DUPLICATE_SLUG" ? error.code : "INVALID";
  // The error's kind and Prisma code only: never a query, values or member data.
  const code =
    error && typeof error === "object" && "code" in error && typeof error.code === "string"
      ? error.code
      : undefined;
  console.error(
    JSON.stringify({
      event: "member.admin.failed",
      kind: error instanceof Error ? error.name : typeof error,
      ...(code ? { code } : {}),
    }),
  );
  return "UNAVAILABLE";
}

export function noStore() {
  setResponseHeader("Cache-Control", "private, no-store");
}
