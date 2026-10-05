-- Committed separately so later migrations and code can use the new values.
ALTER TYPE "BookingNotificationKind" ADD VALUE 'RESPONDED';
ALTER TYPE "BookingNotificationKind" ADD VALUE 'REMINDER';
