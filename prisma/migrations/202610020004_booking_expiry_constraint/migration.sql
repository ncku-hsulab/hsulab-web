-- A separate migration commits the enum addition before the constraint uses it.
ALTER TABLE "Booking"
  DROP CONSTRAINT "Booking_status_times_check",
  ADD CONSTRAINT "Booking_status_times_check" CHECK (
    ("status" = 'PENDING' AND "confirmedAt" IS NULL AND "canceledAt" IS NULL)
    OR ("status" = 'CONFIRMED' AND "confirmedAt" IS NOT NULL AND "canceledAt" IS NULL)
    OR ("status" IN ('WITHDRAWN', 'DECLINED', 'EXPIRED') AND "confirmedAt" IS NULL AND "canceledAt" IS NULL)
    OR ("status" = 'CANCELED' AND "canceledAt" IS NOT NULL)
  );
