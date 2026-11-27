import { websiteDb } from "@/server/db.server";
import {
  defaultSlotMinutes,
  slotChoices,
  type SlotMinutes,
} from "@/features/booking/lib/time-selection";

type Db = ReturnType<typeof websiteDb>;

/** The site's booking unit; the default until an admin saves one. */
export async function bookingSlotMinutes(db: Db = websiteDb()): Promise<SlotMinutes> {
  const row = await db.bookingPolicy.findUnique({ where: { id: 1 } });
  const value = row?.slotMinutes;
  return slotChoices.find((choice) => choice === value) ?? defaultSlotMinutes;
}
