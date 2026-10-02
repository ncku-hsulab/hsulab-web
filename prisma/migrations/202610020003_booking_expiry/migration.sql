ALTER TYPE "BookingStatus" ADD VALUE 'EXPIRED';
ALTER TYPE "BookingNotificationKind" ADD VALUE 'EXPIRED';
CREATE INDEX "Booking_status_expiresAt_id_idx" ON "Booking"("status", "expiresAt", "id");
