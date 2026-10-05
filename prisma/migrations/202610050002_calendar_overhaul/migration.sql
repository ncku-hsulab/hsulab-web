-- Calendar overhaul: iPhone-style events, group bookings, notification delivery and
-- preferences, push subscriptions, a private ICS feed and weekly booking hours.
-- CreateEnum
CREATE TYPE "ParticipantResponse" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "EventShowAs" AS ENUM ('BUSY', 'FREE');

-- CreateEnum
CREATE TYPE "DeliveryState" AS ENUM ('PENDING', 'SENT', 'SKIPPED', 'FAILED');


-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "notes" VARCHAR(4000),
ADD COLUMN     "sequence" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "url" VARCHAR(2000);

-- AlterTable
ALTER TABLE "MemberEvent" ADD COLUMN     "alerts" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "allDay" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "exdates" TIMESTAMPTZ(3)[] DEFAULT ARRAY[]::TIMESTAMPTZ(3)[],
ADD COLUMN     "icsUid" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
ADD COLUMN     "location" VARCHAR(300),
ADD COLUMN     "notes" VARCHAR(4000),
ADD COLUMN     "recurrence" VARCHAR(200),
ADD COLUMN     "recurrenceEnd" TIMESTAMPTZ(3),
ADD COLUMN     "sequence" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "showAs" "EventShowAs" NOT NULL DEFAULT 'BUSY',
ADD COLUMN     "url" VARCHAR(2000);

-- AlterTable
ALTER TABLE "NotificationOutbox" ADD COLUMN     "actorId" TEXT,
ADD COLUMN     "emailAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "emailNextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "emailState" "DeliveryState" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "occurrenceAt" TIMESTAMPTZ(3),
ADD COLUMN     "pushAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pushNextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "pushSentAt" TIMESTAMPTZ(3),
ADD COLUMN     "pushState" "DeliveryState" NOT NULL DEFAULT 'PENDING',
ALTER COLUMN "bookingId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "BookingParticipant" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "response" "ParticipantResponse" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "invitedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMPTZ(3),

    CONSTRAINT "BookingParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "memberId" TEXT NOT NULL,
    "emailRequests" BOOLEAN NOT NULL DEFAULT true,
    "emailUpdates" BOOLEAN NOT NULL DEFAULT true,
    "emailReminders" BOOLEAN NOT NULL DEFAULT false,
    "pushRequests" BOOLEAN NOT NULL DEFAULT true,
    "pushUpdates" BOOLEAN NOT NULL DEFAULT true,
    "pushReminders" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("memberId")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "endpoint" VARCHAR(2000) NOT NULL,
    "p256dh" VARCHAR(200) NOT NULL,
    "auth" VARCHAR(100) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSuccessAt" TIMESTAMPTZ(3),
    "failures" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarFeed" (
    "memberId" TEXT NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "tokenSealed" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReadAt" TIMESTAMPTZ(3),

    CONSTRAINT "CalendarFeed_pkey" PRIMARY KEY ("memberId")
);

-- CreateTable
CREATE TABLE "BookingSettings" (
    "memberId" TEXT NOT NULL,
    "accepting" BOOLEAN NOT NULL DEFAULT true,
    "timeZone" TEXT NOT NULL DEFAULT 'Asia/Taipei',
    "durations" INTEGER[] DEFAULT ARRAY[30, 60]::INTEGER[],
    "bufferMinutes" INTEGER NOT NULL DEFAULT 0,
    "minNoticeMinutes" INTEGER NOT NULL DEFAULT 60,
    "maxDaysAhead" INTEGER NOT NULL DEFAULT 60,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BookingSettings_pkey" PRIMARY KEY ("memberId")
);

-- CreateTable
CREATE TABLE "AvailabilityRule" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,

    CONSTRAINT "AvailabilityRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AvailabilityException" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "note" VARCHAR(100),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AvailabilityException_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingParticipant_memberId_response_expiresAt_idx" ON "BookingParticipant"("memberId", "response", "expiresAt");

-- CreateIndex
CREATE INDEX "BookingParticipant_response_expiresAt_id_idx" ON "BookingParticipant"("response", "expiresAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BookingParticipant_bookingId_memberId_key" ON "BookingParticipant"("bookingId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_memberId_idx" ON "PushSubscription"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarFeed_tokenHash_key" ON "CalendarFeed"("tokenHash");

-- CreateIndex
CREATE INDEX "AvailabilityRule_memberId_weekday_idx" ON "AvailabilityRule"("memberId", "weekday");

-- CreateIndex
CREATE INDEX "AvailabilityException_memberId_startsAt_endsAt_idx" ON "AvailabilityException"("memberId", "startsAt", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemberEvent_icsUid_key" ON "MemberEvent"("icsUid");

-- CreateIndex
CREATE INDEX "MemberEvent_status_recurrenceEnd_idx" ON "MemberEvent"("status", "recurrenceEnd");

-- CreateIndex
CREATE INDEX "NotificationOutbox_emailState_emailNextAt_idx" ON "NotificationOutbox"("emailState", "emailNextAt");

-- CreateIndex
CREATE INDEX "NotificationOutbox_pushState_pushNextAt_idx" ON "NotificationOutbox"("pushState", "pushNextAt");

-- AddForeignKey
ALTER TABLE "BookingParticipant" ADD CONSTRAINT "BookingParticipant_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingParticipant" ADD CONSTRAINT "BookingParticipant_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingParticipant" ADD CONSTRAINT "BookingParticipant_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "NotificationOutbox_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "MemberEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarFeed" ADD CONSTRAINT "CalendarFeed_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSettings" ADD CONSTRAINT "BookingSettings_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvailabilityRule" ADD CONSTRAINT "AvailabilityRule_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvailabilityException" ADD CONSTRAINT "AvailabilityException_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Existing events got generated UIDs above; new rows get theirs from the application.
ALTER TABLE "MemberEvent" ALTER COLUMN "icsUid" DROP DEFAULT;

-- Every existing booking had exactly one invitee: its recipient. Carry the answer over.
INSERT INTO "BookingParticipant" ("id", "bookingId", "memberId", "invitedById", "response",
  "expiresAt", "invitedAt", "respondedAt")
SELECT gen_random_uuid()::text, b."id", b."recipientId", b."requesterId",
  (CASE
    WHEN b."status" = 'CONFIRMED' THEN 'ACCEPTED'
    WHEN b."status" = 'CANCELED' AND b."confirmedAt" IS NOT NULL THEN 'ACCEPTED'
    WHEN b."status" IN ('DECLINED', 'CANCELED') THEN 'DECLINED'
    WHEN b."status" = 'EXPIRED' THEN 'EXPIRED'
    ELSE 'PENDING'
  END)::"ParticipantResponse",
  b."expiresAt", b."createdAt",
  CASE WHEN b."status" IN ('PENDING', 'WITHDRAWN') THEN NULL
       ELSE COALESCE(b."confirmedAt", b."updatedAt") END
FROM "Booking" b;

ALTER TABLE "Booking" DROP CONSTRAINT "Booking_recipientId_fkey";
DROP INDEX "Booking_recipientId_status_startsAt_idx";
ALTER TABLE "Booking" DROP COLUMN "recipientId";

-- Notifications written before delivery existed are history, not a backlog to send now.
UPDATE "NotificationOutbox" SET "emailState" = 'SKIPPED', "pushState" = 'SKIPPED';
ALTER TABLE "NotificationOutbox" ADD CONSTRAINT "NotificationOutbox_subject_check"
  CHECK ("bookingId" IS NOT NULL OR "eventId" IS NOT NULL);

-- Personal events may overlap (as in Apple Calendar); a member still cannot hold two
-- overlapping booking events, which is what makes concurrent acceptances safe.
ALTER TABLE "MemberEvent" DROP CONSTRAINT "MemberEvent_no_overlap";
ALTER TABLE "MemberEvent" ADD CONSTRAINT "MemberEvent_no_overlap"
  EXCLUDE USING GIST (
    "memberId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  ) WHERE ("status" = 'CONFIRMED' AND "bookingId" IS NOT NULL);
ALTER TABLE "MemberEvent" ADD CONSTRAINT "MemberEvent_alerts_check"
  CHECK (cardinality("alerts") <= 2 AND -1440 <= ALL ("alerts") AND 40320 >= ALL ("alerts"));

ALTER TABLE "AvailabilityRule" ADD CONSTRAINT "AvailabilityRule_range_check"
  CHECK ("weekday" BETWEEN 0 AND 6 AND "startMinute" >= 0 AND "endMinute" <= 1440
    AND "startMinute" < "endMinute");
ALTER TABLE "AvailabilityException" ADD CONSTRAINT "AvailabilityException_range_check"
  CHECK ("startsAt" < "endsAt");
ALTER TABLE "BookingSettings" ADD CONSTRAINT "BookingSettings_limits_check"
  CHECK ("bufferMinutes" BETWEEN 0 AND 240 AND "minNoticeMinutes" BETWEEN 0 AND 43200
    AND "maxDaysAhead" BETWEEN 1 AND 365 AND cardinality("durations") BETWEEN 1 AND 6);
