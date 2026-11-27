-- Site-wide booking rules; the calendar's time unit defaults to 30 minutes.
CREATE TABLE "BookingPolicy" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "slotMinutes" INTEGER NOT NULL DEFAULT 30,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "BookingPolicy_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BookingPolicy_single_row" CHECK ("id" = 1),
    CONSTRAINT "BookingPolicy_slot" CHECK ("slotMinutes" IN (15, 30, 60))
);
