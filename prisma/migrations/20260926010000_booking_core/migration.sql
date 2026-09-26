CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELED');
CREATE TYPE "EventStatus" AS ENUM ('CONFIRMED', 'CANCELED');
CREATE TYPE "BookingNotificationKind" AS ENUM ('REQUESTED', 'CONFIRMED', 'CANCELED');

CREATE TABLE "MemberAvailability" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MemberAvailability_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MemberAvailability_range_check" CHECK ("endsAt" > "startsAt")
);

CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "icsUid" TEXT NOT NULL,
    "confirmedAt" TIMESTAMPTZ(3),
    "canceledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Booking_parties_check" CHECK ("requesterId" <> "recipientId"),
    CONSTRAINT "Booking_range_check" CHECK ("endsAt" > "startsAt" AND "expiresAt" < "startsAt"),
    CONSTRAINT "Booking_status_times_check" CHECK (
      ("status" = 'PENDING' AND "confirmedAt" IS NULL AND "canceledAt" IS NULL)
      OR ("status" = 'CONFIRMED' AND "confirmedAt" IS NOT NULL AND "canceledAt" IS NULL)
      OR ("status" = 'CANCELED' AND "canceledAt" IS NOT NULL)
    )
);

CREATE TABLE "MemberEvent" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "bookingId" TEXT,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'CONFIRMED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "MemberEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MemberEvent_range_check" CHECK ("endsAt" > "startsAt")
);

CREATE TABLE "NotificationOutbox" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "kind" "BookingNotificationKind" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMPTZ(3),
    CONSTRAINT "NotificationOutbox_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MemberAvailability_memberId_startsAt_endsAt_idx" ON "MemberAvailability"("memberId", "startsAt", "endsAt");
CREATE UNIQUE INDEX "Booking_requestKey_key" ON "Booking"("requestKey");
CREATE UNIQUE INDEX "Booking_icsUid_key" ON "Booking"("icsUid");
CREATE INDEX "Booking_recipientId_status_startsAt_idx" ON "Booking"("recipientId", "status", "startsAt");
CREATE INDEX "Booking_requesterId_status_startsAt_idx" ON "Booking"("requesterId", "status", "startsAt");
CREATE INDEX "MemberEvent_memberId_status_startsAt_idx" ON "MemberEvent"("memberId", "status", "startsAt");
CREATE UNIQUE INDEX "MemberEvent_bookingId_memberId_key" ON "MemberEvent"("bookingId", "memberId");
CREATE UNIQUE INDEX "NotificationOutbox_dedupeKey_key" ON "NotificationOutbox"("dedupeKey");
CREATE INDEX "NotificationOutbox_sentAt_createdAt_idx" ON "NotificationOutbox"("sentAt", "createdAt");

ALTER TABLE "MemberAvailability" ADD CONSTRAINT "MemberAvailability_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberEvent" ADD CONSTRAINT "MemberEvent_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemberEvent" ADD CONSTRAINT "MemberEvent_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "NotificationOutbox_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "NotificationOutbox_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A member cannot have overlapping active events, including two concurrent booking acceptances.
ALTER TABLE "MemberEvent" ADD CONSTRAINT "MemberEvent_no_overlap"
  EXCLUDE USING GIST (
    "memberId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  ) WHERE ("status" = 'CONFIRMED');
