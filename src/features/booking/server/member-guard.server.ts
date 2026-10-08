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

export type ActionResult =
  | { ok: true }
  | { ok: false; error: BookingError["code"]; reference?: string };

/** Runs an action for the member and reports a stable error code instead of throwing. */
export async function act(run: (memberId: string) => Promise<unknown>): Promise<ActionResult> {
  let phase: "identity" | "action" = "identity";
  try {
    const memberId = await requireMember();
    phase = "action";
    await run(memberId);
    return { ok: true };
  } catch (error) {
    if (error instanceof BookingError && error.code !== "UNAVAILABLE")
      return { ok: false, error: error.code };
    // Raw messages can contain query inputs, connection credentials or provider tokens.
    const code =
      typeof error === "object" && error && "code" in error && typeof error.code === "string"
        ? error.code
        : "";
    const reference =
      error instanceof BookingError
        ? phase === "identity"
          ? "IDENTITY_UNAVAILABLE"
          : "DEPENDENCY_UNAVAILABLE"
        : /^P\d{4}$/.test(code)
          ? code
          : error instanceof Error &&
              /^(Error|RangeError|TypeError|DriverAdapterError|PrismaClient\w+Error)$/.test(
                error.name,
              )
            ? error.name
            : "UNKNOWN";
    console.error(
      JSON.stringify({
        event: "booking.action.failed",
        phase,
        reference,
        message: `Booking ${phase} failed (${reference})`,
      }),
    );
    return { ok: false, error: "UNAVAILABLE", reference };
  }
}
