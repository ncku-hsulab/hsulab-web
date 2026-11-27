-- Unified notifications (NOTIFICATIONS-DESIGN.md): one Notification per recipient, one
-- NotificationDelivery per outside channel, category × channel preferences, quiet hours
-- and one-time push action tokens. Existing booking notifications and the six booking
-- switches are carried over row for row; then the old tables are dropped. One transaction:
-- the data move either happens completely or not at all.

BEGIN;

CREATE TYPE "NotificationChannel" AS ENUM ('INBOX', 'EMAIL', 'PUSH');
CREATE TYPE "DeliveryChannel" AS ENUM ('EMAIL', 'PUSH');

-- Calendar preferences (個人設定 › 行事曆偏好).
ALTER TABLE "BookingSettings"
  ADD COLUMN "weekStart" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "defaultMeetingMinutes" INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN "defaultAlertMinutes" INTEGER DEFAULT 15,
  ADD CONSTRAINT "BookingSettings_weekStart" CHECK ("weekStart" IN (0, 1)),
  ADD CONSTRAINT "BookingSettings_defaultMeetingMinutes"
    CHECK ("defaultMeetingMinutes" BETWEEN 15 AND 480 AND "defaultMeetingMinutes" % 15 = 0);

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "topic" VARCHAR(80) NOT NULL,
    "category" VARCHAR(40) NOT NULL,
    "subjectType" VARCHAR(40) NOT NULL,
    "subjectId" VARCHAR(128) NOT NULL,
    "actorId" TEXT,
    "data" JSONB NOT NULL DEFAULT '{}',
    "url" VARCHAR(2000) NOT NULL,
    "dedupeKey" VARCHAR(300) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activeUntil" TIMESTAMPTZ(3),
    "readAt" TIMESTAMPTZ(3),
    "archivedAt" TIMESTAMPTZ(3),
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationDelivery" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "channel" "DeliveryChannel" NOT NULL,
    "state" "DeliveryState" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMPTZ(3),
    "errorCode" VARCHAR(40),
    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "NotificationSettings" (
    "memberId" TEXT NOT NULL,
    "quietStart" INTEGER,
    "quietEnd" INTEGER,
    "timeZone" VARCHAR(100) NOT NULL DEFAULT 'Asia/Taipei',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "NotificationSettings_pkey" PRIMARY KEY ("memberId"),
    CONSTRAINT "NotificationSettings_quiet" CHECK (
      ("quietStart" IS NULL AND "quietEnd" IS NULL) OR
      ("quietStart" BETWEEN 0 AND 1439 AND "quietEnd" BETWEEN 0 AND 1439
        AND "quietStart" <> "quietEnd")
    )
);

CREATE TABLE "NotificationActionToken" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "actions" TEXT[],
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotificationActionToken_pkey" PRIMARY KEY ("id")
);

-- Old outbox rows → Notification. Topics and categories follow the registry:
-- REQUESTED is "invitation" (預約邀請), REMINDER is "reminder", the rest "booking"
-- (結果與變更), matching the old emailRequests / emailUpdates / emailReminders switches.
-- Rendering facts are taken from the booking or event as they are now.
INSERT INTO "Notification" (
  "id", "recipientId", "topic", "category", "subjectType", "subjectId", "actorId", "data",
  "url", "dedupeKey", "createdAt", "activeUntil", "readAt", "archivedAt"
)
SELECT
  o."id",
  o."recipientId",
  CASE o."kind"::text WHEN 'REMINDER' THEN 'reminder.event'
    ELSE 'booking.' || lower(o."kind"::text) END,
  CASE o."kind"::text WHEN 'REQUESTED' THEN 'invitation' WHEN 'REMINDER' THEN 'reminder'
    ELSE 'booking' END,
  CASE WHEN o."kind"::text = 'REMINDER' THEN 'event' ELSE 'booking' END,
  CASE WHEN o."kind"::text = 'REMINDER' THEN o."eventId" ELSE o."bookingId" END,
  NULLIF(o."actorId", ''),
  CASE WHEN o."kind"::text = 'REMINDER' THEN jsonb_strip_nulls(jsonb_build_object(
      'title', COALESCE(eb."purpose", e."title", '行程'),
      'startsAt', to_char(o."occurrenceAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'endsAt', to_char(o."occurrenceEnd" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'location', COALESCE(eb."location", e."location"),
      'allDay', e."allDay",
      'minutes', (substring(o."dedupeKey" from ':reminder:(-?[0-9]+)$'))::int
    ))
    ELSE jsonb_strip_nulls(jsonb_build_object(
      'title', b."purpose",
      'startsAt', to_char(b."startsAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'endsAt', to_char(b."endsAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'location', b."location",
      'organizerId', b."requesterId",
      'response', CASE WHEN o."kind"::text <> 'RESPONDED' THEN NULL
        WHEN o."dedupeKey" LIKE '%:left:%' THEN 'left' ELSE 'accepted' END
    )) END,
  CASE
    WHEN o."bookingId" IS NOT NULL THEN '/workspace/calendar?booking=' || o."bookingId"
    WHEN o."occurrenceAt" IS NOT NULL THEN '/workspace/calendar?event=' || o."eventId" || '&at='
      || replace(to_char(o."occurrenceAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), ':', '%3A')
    ELSE '/workspace/calendar?event=' || o."eventId" END,
  -- Every key now ends with its recipient; reminder keys did not.
  CASE WHEN o."kind"::text = 'REMINDER' THEN o."dedupeKey" || ':' || o."recipientId"
    ELSE o."dedupeKey" END,
  o."createdAt",
  CASE WHEN o."kind"::text = 'REMINDER' THEN o."occurrenceEnd" ELSE b."endsAt" END,
  o."readAt",
  -- A reminder for an event that was deleted no longer shows in the inbox.
  CASE WHEN o."kind"::text = 'REMINDER' AND e."status" IS DISTINCT FROM 'CONFIRMED'
    THEN CURRENT_TIMESTAMP END
FROM "NotificationOutbox" o
LEFT JOIN "Booking" b ON b."id" = o."bookingId"
LEFT JOIN "MemberEvent" e ON e."id" = o."eventId"
LEFT JOIN "Booking" eb ON eb."id" = e."bookingId";

-- Both outside channels keep their state, attempts, next attempt and send time.
INSERT INTO "NotificationDelivery" ("id", "notificationId", "channel", "state", "attempts", "nextAt", "sentAt")
SELECT o."id" || ':email', o."id", 'EMAIL'::"DeliveryChannel", o."emailState", o."emailAttempts", o."emailNextAt", o."sentAt"
FROM "NotificationOutbox" o
UNION ALL
SELECT o."id" || ':push', o."id", 'PUSH'::"DeliveryChannel", o."pushState", o."pushAttempts", o."pushNextAt", o."pushSentAt"
FROM "NotificationOutbox" o;

-- The six booking switches become explicit category × channel rows.
ALTER TABLE "NotificationPreference" RENAME TO "_LegacyNotificationPreference";
ALTER TABLE "_LegacyNotificationPreference"
  RENAME CONSTRAINT "NotificationPreference_pkey" TO "_LegacyNotificationPreference_pkey";
ALTER TABLE "_LegacyNotificationPreference"
  RENAME CONSTRAINT "NotificationPreference_memberId_fkey" TO "_LegacyNotificationPreference_memberId_fkey";

CREATE TABLE "NotificationPreference" (
    "memberId" TEXT NOT NULL,
    "category" VARCHAR(40) NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("memberId", "category", "channel")
);

INSERT INTO "NotificationPreference" ("memberId", "category", "channel", "enabled", "updatedAt")
SELECT p."memberId", v."category", v."channel"::"NotificationChannel", v."enabled", p."updatedAt"
FROM "_LegacyNotificationPreference" p
CROSS JOIN LATERAL (VALUES
  ('invitation', 'EMAIL', p."emailRequests"),
  ('booking', 'EMAIL', p."emailUpdates"),
  ('reminder', 'EMAIL', p."emailReminders"),
  ('invitation', 'PUSH', p."pushRequests"),
  ('booking', 'PUSH', p."pushUpdates"),
  ('reminder', 'PUSH', p."pushReminders")
) AS v("category", "channel", "enabled");

DROP TABLE "_LegacyNotificationPreference";
DROP TABLE "NotificationOutbox";
DROP TYPE "BookingNotificationKind";

CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");
CREATE INDEX "Notification_recipientId_createdAt_id_idx" ON "Notification"("recipientId", "createdAt", "id");
CREATE INDEX "Notification_recipientId_readAt_idx" ON "Notification"("recipientId", "readAt");
CREATE INDEX "Notification_subjectType_subjectId_idx" ON "Notification"("subjectType", "subjectId");
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");
CREATE INDEX "NotificationDelivery_state_nextAt_idx" ON "NotificationDelivery"("state", "nextAt");
CREATE UNIQUE INDEX "NotificationDelivery_notificationId_channel_key" ON "NotificationDelivery"("notificationId", "channel");
CREATE UNIQUE INDEX "NotificationActionToken_tokenHash_key" ON "NotificationActionToken"("tokenHash");
CREATE INDEX "NotificationActionToken_notificationId_idx" ON "NotificationActionToken"("notificationId");
CREATE INDEX "NotificationActionToken_expiresAt_idx" ON "NotificationActionToken"("expiresAt");

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationSettings" ADD CONSTRAINT "NotificationSettings_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationActionToken" ADD CONSTRAINT "NotificationActionToken_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
