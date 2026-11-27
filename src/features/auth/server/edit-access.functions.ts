import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { hasLevel } from "@/features/auth/lib/website-level";
import { currentIdentity, hasWebsiteSession } from "./identity.server";
import {
  canEditPost,
  canEditPublication,
  requireMember,
  type Actor,
  type Identity,
} from "./permissions.server";
import { websiteDb } from "@/server/db.server";

/**
 * What a public page may offer to edit:
 * - `blog`: editors, or a member who authors the post;
 * - `news`: editors only (a member named on news still cannot edit it);
 * - `publication`: editors, or a member who authors the output;
 * - `profile`: the member themself (their own 我的公開頁);
 * - `member`: administrators, who edit any member.
 */
export const editTargetKinds = ["blog", "news", "publication", "profile", "member"] as const;
export type EditTarget = { kind: (typeof editTargetKinds)[number]; id: string };

const editTarget = z.strictObject({
  kind: z.enum(editTargetKinds),
  id: z
    .string()
    .min(8)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/),
});
const editAccessInput = z.strictObject({ targets: z.array(editTarget).min(1).max(8) });

type AuthorTables = Parameters<typeof canEditPost>[0];

async function allows(db: AuthorTables, actor: Actor, target: EditTarget): Promise<boolean> {
  switch (target.kind) {
    case "blog":
      return canEditPost(db, actor, target.id);
    case "news":
      return hasLevel(actor.level, "editor");
    case "publication":
      return canEditPublication(db, actor, target.id);
    case "profile":
      return actor.actorMemberId === target.id;
    case "member":
      return hasLevel(actor.level, "admin");
  }
}

/**
 * One boolean per target, in order. Anyone without a linked, signed-in member gets all false,
 * as does any lookup that fails: this only decides whether a pencil appears, and every
 * workspace read and write authorizes again on its own.
 */
export const readEditAccess = createServerOnlyFn(
  async (identity: Identity, input: unknown, db: AuthorTables = websiteDb()) => {
    const parsed = editAccessInput.safeParse(input);
    if (!parsed.success) return [];
    const { targets } = parsed.data;
    let actor: Actor;
    try {
      actor = requireMember(identity, (code) => new Error(code));
    } catch {
      return targets.map(() => false);
    }
    return Promise.all(targets.map((target) => allows(db, actor, target).catch(() => false)));
  },
);

/**
 * Asked by public pages after hydration, so their HTML stays the same (and cacheable) for
 * every visitor. The answer is private and never stored; visitors without a session cookie
 * are answered without reaching the identity service or the database.
 */
export const getEditAccess = createServerFn({ method: "GET" })
  .validator(editAccessInput)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!(await hasWebsiteSession())) return data.targets.map(() => false);
    const identity = await currentIdentity().catch(() => null);
    return readEditAccess(identity, data);
  });
