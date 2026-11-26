import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { currentIdentity } from "@/features/auth/server/identity.server";

/** Shared checks for the member admin and directory server functions (server only). */

export const idSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

export type Identity = Awaited<ReturnType<typeof currentIdentity>>;
export type Code = "FORBIDDEN" | "INVALID" | "CONFLICT" | "UNAVAILABLE";

export class MemberError extends Error {
  constructor(public readonly code: Code) {
    super(code);
  }
}

export function admin(identity: Identity) {
  if (identity?.state === "unavailable") throw new MemberError("UNAVAILABLE");
  if (identity?.state !== "authenticated" || !identity.member || !identity.roles.includes("admin"))
    throw new MemberError("FORBIDDEN");
  return {
    actorIssuer: identity.issuer,
    actorSubject: identity.subject,
    actorMemberId: identity.member.id,
  };
}

export function linkedMember(identity: Identity) {
  if (identity?.state === "unavailable") throw new MemberError("UNAVAILABLE");
  if (identity?.state !== "authenticated" || !identity.member) throw new MemberError("FORBIDDEN");
  return {
    memberId: identity.member.id,
    actorIssuer: identity.issuer,
    actorSubject: identity.subject,
    actorMemberId: identity.member.id,
  };
}

export function validated<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new MemberError("INVALID");
  return result.data;
}

export function failure(error: unknown): Code {
  if (error instanceof MemberError) return error.code;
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
