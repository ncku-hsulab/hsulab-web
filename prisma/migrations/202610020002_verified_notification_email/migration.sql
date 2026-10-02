ALTER TABLE "Member"
ADD COLUMN "notificationEmail" VARCHAR(254),
ADD COLUMN "notificationEmailObservedAt" TIMESTAMPTZ(3);
