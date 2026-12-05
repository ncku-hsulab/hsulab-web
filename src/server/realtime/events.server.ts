import { z } from "zod";
import type { Prisma, PrismaClient } from "@/generated/prisma/client.js";

/** The channel `RealtimeEvent` inserts notify on (empty payload; rows carry the rest). */
export const EVENTS_CHANNEL = "website_events";

/**
 * What open workspace pages hear about. An event names what changed; pages fetch the details
 * through the normal, authorized server functions. Add a kind here and to
 * features/realtime/lib/kinds.ts.
 */
export const eventData = {
  /** A notification arrived, or some were read or removed (動態 and the badges). */
  notifications: z.object({ type: z.enum(["new", "read"]) }),
  /** A booking or calendar entry of this member changed (invited, answered, canceled…). */
  calendar: z.object({ bookingId: z.string().max(128).optional() }),
} as const;

export type EventKind = keyof typeof eventData;
export type EventData<K extends EventKind> = z.infer<(typeof eventData)[K]>;

/** Who may receive an event; checked on the server for every connection. */
export type Audience = { memberIds: readonly string[] } | { everyone: true };

export type RealtimeEvent = {
  [K in EventKind]: { kind: K; audience: Audience; data: EventData<K> };
}[EventKind];

type Writer = Pick<PrismaClient, "realtimeEvent"> | Pick<Prisma.TransactionClient, "realtimeEvent">;

/**
 * Publishes events. Inside a transaction they are delivered only after commit and never after
 * a rollback: the rows and their NOTIFY (a statement trigger) belong to the transaction.
 */
export async function publish(tx: Writer, ...events: RealtimeEvent[]): Promise<void> {
  const rows = events.flatMap((event) => {
    const data = eventData[event.kind].parse(event.data);
    const memberIds =
      "memberIds" in event.audience ? [...new Set(event.audience.memberIds)].filter(Boolean) : [];
    const everyone = "everyone" in event.audience;
    if (!everyone && !memberIds.length) return [];
    return [{ kind: event.kind, memberIds, everyone, data: data as Prisma.InputJsonValue }];
  });
  if (rows.length) await tx.realtimeEvent.createMany({ data: rows });
}

/** One stored event as the hub reads it. */
export type StoredEvent = {
  id: bigint;
  kind: string;
  memberIds: string[];
  everyone: boolean;
  data: unknown;
  createdAt: Date;
};

export function visibleTo(
  event: Pick<StoredEvent, "memberIds" | "everyone">,
  viewer: { memberId: string },
): boolean {
  return event.everyone || event.memberIds.includes(viewer.memberId);
}
