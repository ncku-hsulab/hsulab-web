import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { websiteDb } from "@/server/db.server";
import { currentIdentity } from "@/features/auth/server/identity.server";
import { auditActor, requireAdmin } from "@/features/auth/server/permissions.server";
import { slotChoices } from "@/features/booking/lib/time-selection";
import { BookingError } from "./booking.server";
import { bookingSlotMinutes } from "./booking-policy.server";

export const getBookingPolicyFn = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "private, no-store");
  const identity = await currentIdentity();
  requireAdmin(identity, (code) => new BookingError(code));
  return { slotMinutes: await bookingSlotMinutes() };
});

const policySchema = z.object({
  slotMinutes: z.union(slotChoices.map((choice) => z.literal(choice))),
});

/** Admins only; applies to new selections and suggestions, existing events keep their times. */
export const setBookingPolicyFn = createServerFn({ method: "POST" })
  .validator(policySchema)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    try {
      const actor = requireAdmin(await currentIdentity(), (code) => new BookingError(code));
      await websiteDb().$transaction(async (tx) => {
        await tx.bookingPolicy.upsert({
          where: { id: 1 },
          create: { id: 1, slotMinutes: data.slotMinutes },
          update: { slotMinutes: data.slotMinutes },
        });
        await tx.contentAudit.create({
          data: {
            ...auditActor(actor),
            kind: "booking-policy",
            contentId: "site",
            action: "update",
            version: data.slotMinutes,
          },
        });
      });
      return { ok: true as const };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof BookingError ? error.code : ("UNAVAILABLE" as const),
      };
    }
  });
