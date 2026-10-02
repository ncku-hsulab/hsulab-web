import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity, fetchCentralAccounts } from "@/features/auth/server/identity.server";
import { websiteDb } from "@/server/db.server";

async function administrator() {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  if (identity?.state !== "authenticated" || !identity.member || !identity.roles.includes("admin"))
    return null;
  return identity;
}
export const getLinkableAccounts = createServerFn({ method: "GET" })
  .validator(z.object({ query: z.string().trim().min(2).max(100) }))
  .handler(async ({ data }) => {
    if (!(await administrator())) return { state: "FORBIDDEN" as const, items: [] };
    try {
      return { state: "ready" as const, items: await fetchCentralAccounts(data) };
    } catch {
      return { state: "UNAVAILABLE" as const, items: [] };
    }
  });
export const linkMemberAccount = createServerFn({ method: "POST" })
  .validator(
    z.strictObject({
      id: z.string().min(8).max(128),
      version: z.number().int().positive(),
      subject: z.uuid().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await administrator();
    if (!identity?.member) return { ok: false as const, error: "FORBIDDEN" };
    try {
      if (
        data.subject &&
        !(await fetchCentralAccounts({ subject: data.subject })).some(
          (account) => account.subject === data.subject,
        )
      )
        return { ok: false as const, error: "INVALID" };
      const item = await websiteDb().$transaction(async (tx) => {
        const changed = await tx.member.updateMany({
          where: { id: data.id, version: data.version },
          data: {
            centralIssuer: data.subject ? identity.issuer : null,
            centralSubject: data.subject,
            notificationEmail: null,
            notificationEmailObservedAt: null,
            version: { increment: 1 },
          },
        });
        if (changed.count !== 1) throw new Error("CONFLICT");
        await tx.contentAudit.create({
          data: {
            kind: "member",
            contentId: data.id,
            action: data.subject ? "link" : "unlink",
            actorIssuer: identity.issuer,
            actorSubject: identity.subject,
            actorMemberId: identity.member!.id,
            version: data.version + 1,
          },
        });
        return { id: data.id, version: data.version + 1 };
      });
      return { ok: true as const, item };
    } catch (error) {
      return {
        ok: false as const,
        error:
          error instanceof Error && error.message === "CONFLICT"
            ? "CONFLICT"
            : error && typeof error === "object" && "code" in error && error.code === "P2002"
              ? "ALREADY_LINKED"
              : "UNAVAILABLE",
      };
    }
  });
