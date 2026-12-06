import type { Prisma } from "@/generated/prisma/client.js";
import { notify } from "@/features/notifications/server/notify.server";
import {
  collaborationTopics,
  editWindow,
  type ContentNotificationData,
} from "./collaboration-topics";

type Tx = Prisma.TransactionClient;
export type ContentSubject = { type: "post" | "publication"; id: string };

/** The member authors (not external names) an item has right now. */
export async function memberAuthorIds(tx: Tx, subject: ContentSubject) {
  const rows =
    subject.type === "post"
      ? await tx.postAuthor.findMany({ where: { postId: subject.id }, select: { memberId: true } })
      : await tx.publicationAuthor.findMany({
          where: { publicationId: subject.id },
          select: { memberId: true },
        });
  return [...new Set(rows.flatMap((row) => (row.memberId ? [row.memberId] : [])))];
}

/**
 * Tells an item's member authors what someone else did to it, inside the transaction that
 * did it: newly listed co-authors hear they were added; the others that it was edited
 * (once an hour per editor; saving a published item's draft revision counts), published,
 * updated on the site, taken down or showcased. The actor is skipped.
 */
export async function notifyCollaborators(
  tx: Tx,
  input: {
    subject: ContentSubject;
    data: ContentNotificationData;
    actorId: string;
    change: "create" | "update" | "publish" | "publish-update" | "unpublish" | "showcase";
    before: readonly string[];
    after: readonly string[];
    /** The item version this change produced, for idempotent keys. */
    version: number;
  },
) {
  const base = { subject: input.subject, actorId: input.actorId, data: input.data };
  const key = `${input.subject.type}:${input.subject.id}`;
  const added = input.after.filter((id) => !input.before.includes(id));
  // Authors change when an item is created or edited, or when a revision reaches the item.
  if (added.length)
    await notify(tx, collaborationTopics.coauthorAdded, {
      ...base,
      recipients: added,
      dedupeKey: `${key}:coauthor:${input.version}`,
    });
  const staying = input.after.filter((id) => !added.includes(id));
  if (input.change === "update" && staying.length)
    await notify(tx, collaborationTopics.edited, {
      ...base,
      recipients: staying,
      dedupeKey: `${key}:edited:${input.actorId}:${editWindow()}`,
    });
  const announce = {
    publish: collaborationTopics.published,
    "publish-update": collaborationTopics.updatePublished,
    unpublish: collaborationTopics.unpublished,
    showcase: collaborationTopics.showcased,
  } as const;
  if (input.change in announce && input.after.length)
    await notify(tx, announce[input.change as keyof typeof announce], {
      ...base,
      recipients: input.after,
      dedupeKey: `${key}:${input.change}:${input.version}`,
    });
}
