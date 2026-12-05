import { publish } from "@/server/realtime/events.server";

type Writer = Parameters<typeof publish>[0];

/**
 * Tells these members' open calendars to reload (other tabs, other devices, the other side of
 * a booking). In a transaction it is sent only after commit.
 */
export function calendarChanged(tx: Writer, memberIds: readonly string[], bookingId?: string) {
  return publish(tx, {
    kind: "calendar",
    audience: { memberIds },
    data: bookingId ? { bookingId } : {},
  });
}
