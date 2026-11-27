import { randomBytes } from "node:crypto";

/**
 * A CUID-shaped id for rows whose id is needed before the insert (to link rows created in
 * the same statement). "c", 8 base-36 time digits, then 16 random base-36 digits (~82 bits),
 * so ids from here and from Prisma share one format and roughly sort by creation.
 */
export function newId(now = Date.now()): string {
  const time = now.toString(36).slice(-8).padStart(8, "0");
  const bytes = randomBytes(16);
  let random = "";
  for (const byte of bytes) random += (byte % 36).toString(36);
  return `c${time}${random}`;
}
