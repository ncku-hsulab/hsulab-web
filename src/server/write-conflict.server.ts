import { z } from "zod";

const rawConflict = z.object({
  code: z.literal("P2010"),
  meta: z.object({
    driverAdapterError: z.object({
      cause: z.object({ originalCode: z.enum(["40001", "40P01"]) }),
    }),
  }),
});

/** Prisma's pg adapter wraps raw-query serialization failures separately. */
export function isWriteConflict(error: unknown): boolean {
  return (
    (error !== null &&
      typeof error === "object" &&
      "code" in error &&
      ["P2003", "P2034"].includes(String(error.code))) ||
    rawConflict.safeParse(error).success
  );
}
