-- Approved 2026-10-08: no extra bookable slots and no booking rules (durations, buffer,
-- notice, horizon). Meetings are arranged on the calendar in 15-minute steps; working hours
-- and time off remain as a hint. Destructive: these settings are not kept.
DROP TABLE "MemberAvailability";

ALTER TABLE "BookingSettings" DROP COLUMN "durations",
DROP COLUMN "bufferMinutes",
DROP COLUMN "minNoticeMinutes",
DROP COLUMN "maxDaysAhead";
