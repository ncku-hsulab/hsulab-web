-- Approved 2026-11-26: every booking has a category; existing ones are general meetings.
CREATE TYPE "BookingCategory" AS ENUM ('PROGRESS', 'PAPER', 'MEETING', 'OTHER');

ALTER TABLE "Booking" ADD COLUMN "category" "BookingCategory" NOT NULL DEFAULT 'MEETING';
