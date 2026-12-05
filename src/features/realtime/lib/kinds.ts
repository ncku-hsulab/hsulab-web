/**
 * What the server's realtime events say (src/server/realtime/events.server.ts): what changed,
 * never the details. Pages refetch through their normal server functions.
 */
export type EventDataByKind = {
  notifications: { type: "new" | "read" };
  calendar: { bookingId?: string };
  /** Not a server event: the stream missed too much; refetch everything shown. */
  resync: Record<string, never>;
};

export type EventKind = keyof EventDataByKind;
export const eventKinds: readonly EventKind[] = ["notifications", "calendar", "resync"];

/** `id` is the event's id ("" for `resync`). */
export type EventMeta = { id: string };
export type EventHandler<K extends EventKind> = (data: EventDataByKind[K], meta: EventMeta) => void;
