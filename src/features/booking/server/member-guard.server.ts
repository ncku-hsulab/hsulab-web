import { setResponseHeader } from "@tanstack/react-start/server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { BookingError } from "./booking.server";

/** The signed-in member behind a server function call; never trust a client-sent ID. */
export async function requireMember() {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  if (identity?.state === "unavailable") throw new BookingError("UNAVAILABLE");
  if (!identity || identity.state !== "authenticated" || !identity.member)
    throw new BookingError("FORBIDDEN");
  return identity.member.id;
}

export type ActionResult = { ok: true } | { ok: false; error: BookingError["code"] };

/** Runs an action for the member and reports a stable error code instead of throwing. */
export async function act(run: (memberId: string) => Promise<unknown>): Promise<ActionResult> {
  try {
    await run(await requireMember());
    return { ok: true };
  } catch (error) {
    if (error instanceof BookingError) return { ok: false, error: error.code };
    console.error(JSON.stringify({ event: "booking.action.failed" }));
    return { ok: false, error: "UNAVAILABLE" };
  }
}
