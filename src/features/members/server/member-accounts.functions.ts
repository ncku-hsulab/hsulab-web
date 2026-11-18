import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { currentIdentity, fetchCentralAccounts } from "@/features/auth/server/identity.server";
import { websiteDb } from "@/server/db.server";
import { LinkedElsewhere, linkAccount, previewTakeover } from "./member-account-merge.server";
import { idSchema, MemberError } from "./member-guard.server";

async function administrator() {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  if (identity?.state !== "authenticated" || !identity.member || !identity.roles.includes("admin"))
    return null;
  return identity;
}

/** How a member's binding came to be, read from its audit trail. */
async function bindingOrigin(memberId: string) {
  const db = websiteDb();
  const events = await db.contentAudit.findMany({
    where: {
      kind: "member",
      contentId: memberId,
      action: { in: ["create", "operator-create", "auto-create", "link", "merge-account"] },
    },
    orderBy: { createdAt: "desc" },
    select: { action: true, createdAt: true, actorMemberId: true },
  });
  const created = events.find((event) =>
    ["create", "operator-create", "auto-create"].includes(event.action),
  );
  const linked = events.find((event) => ["link", "merge-account"].includes(event.action));
  // Before login provisioning was audited, an unaudited linked profile could only come from login.
  const origin: "admin" | "operator" | "auto" = linked
    ? "admin"
    : created?.action === "operator-create"
      ? "operator"
      : "auto";
  const actor =
    origin === "admin" && linked
      ? await db.member.findUnique({
          where: { id: linked.actorMemberId },
          select: { displayName: true },
        })
      : null;
  return {
    origin,
    at: (linked ?? created)?.createdAt.toISOString() ?? null,
    by: actor?.displayName ?? null,
  };
}

export const getMemberAccount = createServerFn({ method: "GET" })
  .validator(z.strictObject({ id: idSchema }))
  .handler(async ({ data }) => {
    const identity = await administrator();
    if (!identity) return { state: "FORBIDDEN" as const };
    const member = await websiteDb().member.findUnique({
      where: { id: data.id },
      select: { centralIssuer: true, centralSubject: true },
    });
    if (!member) return { state: "missing" as const };
    if (!member.centralIssuer || !member.centralSubject) return { state: "unlinked" as const };
    const binding = await bindingOrigin(data.id);
    // A binding made under another login origin is never matched at sign-in.
    const stale = member.centralIssuer !== identity.issuer;
    let account: Awaited<ReturnType<typeof fetchCentralAccounts>>[number] | null = null;
    let lookup: "found" | "missing" | "unavailable" = "missing";
    // Portal subjects survive an origin change, so the person can still be named.
    try {
      account =
        (await fetchCentralAccounts({ subject: member.centralSubject })).find(
          (entry) => entry.subject === member.centralSubject,
        ) ?? null;
      lookup = account ? "found" : "missing";
    } catch {
      lookup = "unavailable";
    }
    return {
      state: "linked" as const,
      stale,
      issuer: member.centralIssuer,
      account,
      lookup,
      ...binding,
    };
  });

export const getLinkableAccounts = createServerFn({ method: "GET" })
  .validator(z.object({ query: z.string().trim().min(2).max(100) }))
  .handler(async ({ data }) => {
    const identity = await administrator();
    if (!identity) return { state: "FORBIDDEN" as const, items: [] };
    try {
      const items = await fetchCentralAccounts(data);
      const holders = await websiteDb().member.findMany({
        where: {
          centralIssuer: identity.issuer,
          centralSubject: { in: items.map((item) => item.subject) },
        },
        select: { id: true, displayName: true, isListed: true, centralSubject: true },
      });
      return {
        state: "ready" as const,
        items: items.map((item) => {
          const holder = holders.find((entry) => entry.centralSubject === item.subject);
          return {
            ...item,
            holder: holder
              ? { id: holder.id, displayName: holder.displayName, isListed: holder.isListed }
              : null,
          };
        }),
      };
    } catch {
      return { state: "UNAVAILABLE" as const, items: [] };
    }
  });

/** What taking the account over from its current profile would move, drop or be blocked by. */
export const getAccountTakeover = createServerFn({ method: "GET" })
  .validator(z.strictObject({ id: idSchema, holderId: idSchema }))
  .handler(async ({ data }) => {
    if (!(await administrator())) return { ok: false as const, error: "FORBIDDEN" as const };
    try {
      const preview = await websiteDb().$transaction(
        (tx) => previewTakeover(tx, { targetId: data.id, holderId: data.holderId }),
        { isolationLevel: "RepeatableRead" },
      );
      const { holder } = preview;
      return {
        ok: true as const,
        preview: {
          holder: {
            id: holder.id,
            version: holder.version,
            displayName: holder.displayName,
            isListed: holder.isListed,
          },
          moves: preview.moves,
          replaced: preview.replaced,
          discardedProfile: preview.discardedProfile,
          blockers: preview.blockers,
        },
      };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof MemberError ? error.code : ("UNAVAILABLE" as const),
      };
    }
  });

export const linkMemberAccount = createServerFn({ method: "POST" })
  .validator(
    z.strictObject({
      id: idSchema,
      version: z.number().int().positive(),
      subject: z.uuid().nullable(),
      // Present only after the administrator reviewed the takeover preview.
      takeover: z
        .strictObject({ holderId: idSchema, holderVersion: z.number().int().positive() })
        .optional(),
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
      const item = await linkAccount(
        {
          issuer: identity.issuer,
          subject: identity.subject,
          memberId: identity.member.id,
        },
        data,
      );
      return { ok: true as const, item };
    } catch (error) {
      return {
        ok: false as const,
        error:
          error instanceof LinkedElsewhere
            ? "ALREADY_LINKED"
            : error instanceof MemberError
              ? error.code === "INVALID"
                ? "INVALID"
                : "CONFLICT"
              : "UNAVAILABLE",
      };
    }
  });
